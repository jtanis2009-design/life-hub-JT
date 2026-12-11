# Uquna Overwatch screenshot helper (Windows). No Overwolf needed.
# Press F9 in Overwatch on your match history or the scoreboard (Tab) / end-of-match screen:
# it takes a screenshot and sends it to your Uquna account. Uquna (Overwatch page on your phone)
# reads it with its AI and adds the games and your stats.
param([switch]$DryRun, [string]$TestImage)
$ErrorActionPreference = 'Stop'
$FBKey = 'AIzaSyDYVE8Uk3s277R3fYXH3adm6w_HMnS3EPE'
$Docs = 'projects/workout-log-jasontanis/databases/(default)/documents'
$Dir = if ($env:APPDATA) { Join-Path $env:APPDATA 'UqunaOW' } else { Join-Path $HOME '.uquna-ow' }
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
$AuthFile = Join-Path $Dir 'auth.json'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Save-Auth($a) { $a | ConvertTo-Json | Set-Content -Path $AuthFile -Encoding UTF8 }
function Load-Auth { if (Test-Path $AuthFile) { try { return Get-Content $AuthFile -Raw | ConvertFrom-Json } catch { } } return $null }

function Login([string]$email, [string]$password) {
  $body = @{ email = $email; password = $password; returnSecureToken = $true } | ConvertTo-Json
  try { $d = Invoke-RestMethod -Method Post -Uri "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=$FBKey" -ContentType 'application/json' -Body $body }
  catch { throw 'Wrong email or password (use the same as in Uquna / Workout).' }
  Save-Auth @{ uid = $d.localId; email = $d.email; rt = $d.refreshToken; it = $d.idToken; exp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + [int]$d.expiresIn * 1000 }
  return $d.email
}
function Get-Token {
  $a = Load-Auth; if (-not $a -or -not $a.rt) { return $null }
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  if ($a.it -and $now -lt ($a.exp - 60000)) { return $a }
  try { $d = Invoke-RestMethod -Method Post -Uri "https://securetoken.googleapis.com/v1/token?key=$FBKey" -ContentType 'application/x-www-form-urlencoded' -Body ("grant_type=refresh_token&refresh_token=" + [Uri]::EscapeDataString($a.rt)) }
  catch { throw 'Could not reach Uquna (internet?) or your login expired: log in again.' }
  $n = @{ uid = $a.uid; email = $a.email; rt = $(if ($d.refresh_token) { $d.refresh_token } else { $a.rt }); it = $d.id_token; exp = $now + [int]$d.expires_in * 1000 }
  Save-Auth $n; return [pscustomobject]$n
}

# a screenshot of the screen Overwatch is on, as JPEG (max 1920 px wide, under ~600 KB so it fits in one cloud document)
function Get-ShotJpeg {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $h = [UqHot]::GetForegroundWindow()
  $scr = if ($h -ne [IntPtr]::Zero) { [System.Windows.Forms.Screen]::FromHandle($h) } else { [System.Windows.Forms.Screen]::PrimaryScreen }
  $b = $scr.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $g.Dispose()
  return (Convert-Jpeg $bmp)
}
function Convert-Jpeg($bmp) {
  $w = [Math]::Min(1920, $bmp.Width); $hh = [int]($bmp.Height * $w / $bmp.Width)
  $small = New-Object System.Drawing.Bitmap $bmp, $w, $hh
  $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
  foreach ($q in 80, 65, 50, 40) {
    $p = New-Object System.Drawing.Imaging.EncoderParameters 1
    $p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$q)
    $ms = New-Object System.IO.MemoryStream; $small.Save($ms, $enc, $p); $bytes = $ms.ToArray(); $ms.Dispose()
    if ($bytes.Length -lt 600KB) { break }
  }
  $small.Dispose(); $bmp.Dispose(); return $bytes
}

# put it in the cloud next to Uquna's data; Uquna picks it up, reads it and deletes it
function Send-Shot([byte[]]$bytes) {
  $t = Get-Token; if (-not $t) { throw 'Not logged in.' }
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $id = 'owshot-' + $now
  $doc = @{ fields = @{ owshot = @{ booleanValue = $true }; at = @{ integerValue = "$now" }; mime = @{ stringValue = 'image/jpeg' }; img = @{ stringValue = [Convert]::ToBase64String($bytes) } } } | ConvertTo-Json -Depth 5 -Compress
  $url = "https://firestore.googleapis.com/v1/$Docs/users/$($t.uid)/hub/$id"
  if ($DryRun) { return "DRYRUN PATCH $url ($($doc.Length) bytes)" }
  Invoke-RestMethod -Method Patch -Uri $url -Headers @{ Authorization = "Bearer $($t.it)" } -ContentType 'application/json' -Body $doc | Out-Null
  return 'sent'
}

if ($TestImage) {   # for testing: send a picture file instead of the screen
  $bytes = [IO.File]::ReadAllBytes($TestImage); Send-Shot $bytes; return
}

# ---------- the app: tray icon, F9 hotkey, login window ----------
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Windows.Forms;
public class UqHot : Form {
  [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr h, int id, uint mod, uint vk);
  [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  public event EventHandler Pressed;
  public bool Ok;
  public UqHot(uint vk) { ShowInTaskbar = false; WindowState = FormWindowState.Minimized; FormBorderStyle = FormBorderStyle.FixedToolWindow; Opacity = 0; Ok = RegisterHotKey(Handle, 1, 0x4000, vk); }
  protected override void SetVisibleCore(bool v) { base.SetVisibleCore(false); }
  protected override void WndProc(ref Message m) { if (m.Msg == 0x0312 && Pressed != null) Pressed(this, EventArgs.Empty); base.WndProc(ref m); }
  protected override void OnFormClosed(FormClosedEventArgs e) { UnregisterHotKey(Handle, 1); base.OnFormClosed(e); }
}
'@

function Show-Login {
  $f = New-Object System.Windows.Forms.Form; $f.Text = 'Uquna for Overwatch'; $f.Size = New-Object System.Drawing.Size 360, 260; $f.StartPosition = 'CenterScreen'; $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false; $f.TopMost = $true
  $l = New-Object System.Windows.Forms.Label; $l.Text = "Log in with your Uquna email and password`n(the same as in Uquna / Workout)."; $l.SetBounds(16, 12, 320, 36); $f.Controls.Add($l)
  $e = New-Object System.Windows.Forms.TextBox; $e.SetBounds(16, 56, 312, 24); $f.Controls.Add($e)
  $p = New-Object System.Windows.Forms.TextBox; $p.SetBounds(16, 92, 312, 24); $p.UseSystemPasswordChar = $true; $f.Controls.Add($p)
  $msg = New-Object System.Windows.Forms.Label; $msg.SetBounds(16, 124, 320, 34); $msg.ForeColor = 'Firebrick'; $f.Controls.Add($msg)
  $b = New-Object System.Windows.Forms.Button; $b.Text = 'Log in'; $b.SetBounds(228, 166, 100, 30); $f.Controls.Add($b); $f.AcceptButton = $b
  $e.Text = ''; $script:loginOk = $false
  $b.Add_Click({ try { Login $e.Text.Trim() $p.Text | Out-Null; $script:loginOk = $true; $f.Close() } catch { $msg.Text = $_.Exception.Message } })
  [void]$f.ShowDialog(); return $script:loginOk
}

if (-not (Load-Auth)) { if (-not (Show-Login)) { return } }

$icon = New-Object System.Windows.Forms.NotifyIcon
$icon.Icon = [System.Drawing.SystemIcons]::Application
$ico = Join-Path $PSScriptRoot 'uquna.ico'; if (Test-Path $ico) { $icon.Icon = New-Object System.Drawing.Icon $ico }
$icon.Text = 'Uquna for Overwatch: F9 = send screenshot'; $icon.Visible = $true
function Tip([string]$title, [string]$text, $kind = 'Info') { $icon.ShowBalloonTip(3000, $title, $text, [System.Windows.Forms.ToolTipIcon]::$kind) }

$hot = New-Object UqHot 0x78   # F9
$busy = $false
$hot.add_Pressed({
  if ($script:busy) { return }; $script:busy = $true
  try { $bytes = Get-ShotJpeg; [System.Media.SystemSounds]::Asterisk.Play(); Send-Shot $bytes | Out-Null; Tip 'Sent to Uquna ✓' 'Open Overwatch in Uquna on your phone to add the games.' }
  catch { Tip 'Uquna: not sent' $_.Exception.Message 'Warning'; [System.Media.SystemSounds]::Hand.Play() }
  $script:busy = $false
})

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$who = (Load-Auth).email
$hdr = $menu.Items.Add("Logged in as $who"); $hdr.Enabled = $false
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'Uquna for Overwatch.lnk'
$auto = New-Object System.Windows.Forms.ToolStripMenuItem 'Start with Windows'; $auto.Checked = Test-Path $startup
$auto.add_Click({
  if (Test-Path $startup) { Remove-Item $startup; $auto.Checked = $false }
  else { $s = (New-Object -ComObject WScript.Shell).CreateShortcut($startup); $s.TargetPath = 'powershell.exe'
    $s.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`""; $s.WorkingDirectory = $PSScriptRoot; $s.Save(); $auto.Checked = $true }
})
[void]$menu.Items.Add($auto)
$out = New-Object System.Windows.Forms.ToolStripMenuItem 'Log out'; $out.add_Click({ Remove-Item $AuthFile -ErrorAction SilentlyContinue; $icon.Visible = $false; $hot.Close(); [System.Windows.Forms.Application]::Exit() }); [void]$menu.Items.Add($out)
$quit = New-Object System.Windows.Forms.ToolStripMenuItem 'Quit'; $quit.add_Click({ $icon.Visible = $false; $hot.Close(); [System.Windows.Forms.Application]::Exit() }); [void]$menu.Items.Add($quit)
$icon.ContextMenuStrip = $menu

if ($hot.Ok) { Tip 'Uquna for Overwatch is on' 'Press F9 on your match history or the scoreboard (Tab) to send it to Uquna.' }
else { Tip 'Uquna: F9 is taken' 'Another program uses F9. Close it and start Uquna for Overwatch again.' 'Warning' }
[System.Windows.Forms.Application]::Run($hot)
