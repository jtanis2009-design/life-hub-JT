# Uquna for Overwatch - PC helper (Windows, no Overwolf needed).
# Runs in the tray. While you play Overwatch it watches the screen (like a screenshot, it never touches the game):
#  - when you open the scoreboard (Tab) it keeps a picture of it (your hero and stats),
#  - when VICTORY / DEFEAT / DRAW shows, it reads the match with Uquna's AI and saves it straight to your Uquna account.
# F9 = send what's on screen by hand (match history, scoreboard, ...).
param([switch]$DryRun, [string]$TestImage, [switch]$Check)
$ErrorActionPreference = 'Stop'
$Version = '3.0.3'
$Site = 'https://jtanis2009-design.github.io/life-hub-JT/pchelper/'
$FBKey = 'AIzaSyDYVE8Uk3s277R3fYXH3adm6w_HMnS3EPE'
$Docs = 'projects/workout-log-jasontanis/databases/(default)/documents'
$Dir = if ($env:APPDATA) { Join-Path $env:APPDATA 'UqunaOW' } else { Join-Path $HOME '.uquna-ow' }
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
$AuthFile = Join-Path $Dir 'auth.json'
$LogFile = Join-Path $Dir 'log.txt'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Log([string]$t) { try { Add-Content -Path $LogFile -Value ("{0:yyyy-MM-dd HH:mm:ss} {1}" -f (Get-Date), $t) -Encoding UTF8
  if ((Get-Item $LogFile).Length -gt 300KB) { $l = Get-Content $LogFile -Tail 800; Set-Content $LogFile $l -Encoding UTF8 } } catch { } }
function NowMs { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
# a problem nothing else caught: write it down and say it, instead of quietly stopping
trap { $msg = $_.Exception.Message; Log "STOPPED: $msg (line $($_.InvocationInfo.ScriptLineNumber))"
  if ($Check) { Write-Host ''; Write-Host "  Problem: $msg" -ForegroundColor Red; Write-Host "  (line $($_.InvocationInfo.ScriptLineNumber))" }
  else { try { Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.MessageBox]::Show("Uquna for Overwatch stopped:`n`n$msg", 'Uquna for Overwatch') } catch { } }
  exit 1 }

# ---------- login (same email and password as Uquna / Workout) ----------
function Save-Auth($a) { $a | ConvertTo-Json | Set-Content -Path $AuthFile -Encoding UTF8 }
function Load-Auth { for ($i = 0; $i -lt 3; $i++) { if (-not (Test-Path $AuthFile)) { return $null }; try { return Get-Content $AuthFile -Raw | ConvertFrom-Json } catch { Start-Sleep -Milliseconds 150 } }; return $null }
function Login([string]$email, [string]$password) {
  $body = @{ email = $email; password = $password; returnSecureToken = $true } | ConvertTo-Json
  try { $d = Invoke-RestMethod -Method Post -Uri "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=$FBKey" -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 20 }
  catch { throw 'Wrong email or password (use the same as in Uquna / Workout).' }
  Save-Auth @{ uid = $d.localId; email = $d.email; rt = $d.refreshToken; it = $d.idToken; exp = (NowMs) + [int]$d.expiresIn * 1000 }
  return $d.email
}
function Get-Token {
  $a = Load-Auth; if (-not $a -or -not $a.rt) { return $null }
  if ($a.it -and (NowMs) -lt ($a.exp - 60000)) { return $a }
  try { $d = Invoke-RestMethod -Method Post -Uri "https://securetoken.googleapis.com/v1/token?key=$FBKey" -ContentType 'application/x-www-form-urlencoded' -Body ("grant_type=refresh_token&refresh_token=" + [Uri]::EscapeDataString($a.rt)) -TimeoutSec 20 }
  catch { throw 'Could not reach Uquna (internet?) or your login expired: log in again.' }
  $n = @{ uid = $a.uid; email = $a.email; rt = $(if ($d.refresh_token) { $d.refresh_token } else { $a.rt }); it = $d.id_token; exp = (NowMs) + [int]$d.expires_in * 1000 }
  Save-Auth $n; return [pscustomobject]$n
}
function FsUrl($t, [string]$doc) { "https://firestore.googleapis.com/v1/$Docs/users/$($t.uid)/hub/$doc" }
function DocId([string]$k) { [regex]::Replace($k, '[^A-Za-z0-9_-]', { param($m) '~' + ([int][char]$m.Value).ToString('x') }) }

# ---------- cloud: screenshots for the phone to read, matches straight into Uquna ----------
function Send-Shot([byte[]]$bytes) {
  $t = Get-Token; if (-not $t) { throw 'Not logged in.' }
  $now = NowMs; $id = 'owshot-' + $now
  $doc = @{ fields = @{ owshot = @{ booleanValue = $true }; at = @{ integerValue = "$now" }; mime = @{ stringValue = 'image/jpeg' }; img = @{ stringValue = [Convert]::ToBase64String($bytes) } } } | ConvertTo-Json -Depth 5 -Compress
  if ($DryRun) { return "DRYRUN PATCH $(FsUrl $t $id) ($($doc.Length) bytes)" }
  Invoke-RestMethod -Method Patch -Uri (FsUrl $t $id) -Headers @{ Authorization = "Bearer $($t.it)" } -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($doc)) -TimeoutSec 60 | Out-Null
  return 'sent'
}
function Save-Item([string]$list, $m) {   # one item of an Uquna list, the way its cloud sync stores it: <list>|<id>
  $t = Get-Token; if (-not $t) { throw 'Not logged in.' }
  $now = NowMs; $k = $list + '|' + $m.id; $m.updated = $now
  $w = @{ writes = @(@{ update = @{ name = "$Docs/users/$($t.uid)/hub/$(DocId $k)"; fields = @{ k = @{ stringValue = $k }; j = @{ stringValue = ($m | ConvertTo-Json -Compress -Depth 6) }; t = @{ integerValue = "$now" }; d = @{ booleanValue = $false } } }
    updateTransforms = @(@{ fieldPath = 's'; setToServerValue = 'REQUEST_TIME' }) }) } | ConvertTo-Json -Depth 12 -Compress
  if ($DryRun) { return "DRYRUN COMMIT $w" }
  Invoke-RestMethod -Method Post -Uri "https://firestore.googleapis.com/v1/${Docs}:commit" -Headers @{ Authorization = "Bearer $($t.it)" } -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($w)) -TimeoutSec 20 | Out-Null
  return 'saved'
}
function Save-Match($m) { Save-Item 'hub.owmatches' $m }
function Get-Items([string]$list) {   # every item of an Uquna list (e.g. your matches), straight from the cloud
  $t = Get-Token; if (-not $t) { return @() }
  $q = @{ structuredQuery = @{ from = @(@{ collectionId = 'hub' }); where = @{ compositeFilter = @{ op = 'AND'; filters = @(
    @{ fieldFilter = @{ field = @{ fieldPath = 'k' }; op = 'GREATER_THAN_OR_EQUAL'; value = @{ stringValue = $list + '|' } } },
    @{ fieldFilter = @{ field = @{ fieldPath = 'k' }; op = 'LESS_THAN'; value = @{ stringValue = $list + '}' } } }) } }; limit = 2000 } } | ConvertTo-Json -Depth 12 -Compress
  $rows = Invoke-RestMethod -Method Post -Uri "https://firestore.googleapis.com/v1/$Docs/users/$($t.uid):runQuery" -Headers @{ Authorization = "Bearer $($t.it)" } -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($q)) -TimeoutSec 30
  $out = New-Object System.Collections.ArrayList
  foreach ($r in @($rows)) { $f = $r.document.fields; if (-not $f -or ($f.d -and $f.d.booleanValue) -or -not $f.j) { continue }; try { [void]$out.Add(($f.j.stringValue | ConvertFrom-Json)) } catch { } }
  return , $out.ToArray()
}

function Save-Value([string]$key, $value) {   # a whole Uquna value, e.g. hub.owcp
  $t = Get-Token; if (-not $t) { throw 'Not logged in.' }
  $now = NowMs
  $w = @{ writes = @(@{ update = @{ name = "$Docs/users/$($t.uid)/hub/$(DocId $key)"; fields = @{ k = @{ stringValue = $key }; j = @{ stringValue = ($value | ConvertTo-Json -Compress -Depth 5) }; t = @{ integerValue = "$now" }; d = @{ booleanValue = $false } } }
    updateTransforms = @(@{ fieldPath = 's'; setToServerValue = 'REQUEST_TIME' }) }) } | ConvertTo-Json -Depth 10 -Compress
  if ($DryRun) { return "DRYRUN COMMIT $w" }
  Invoke-RestMethod -Method Post -Uri "https://firestore.googleapis.com/v1/${Docs}:commit" -Headers @{ Authorization = "Bearer $($t.it)" } -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($w)) -TimeoutSec 20 | Out-Null
}
function Get-Value([string]$key) {
  $t = Get-Token; if (-not $t) { return $null }
  try { $d = Invoke-RestMethod -Uri (FsUrl $t (DocId $key)) -Headers @{ Authorization = "Bearer $($t.it)" } -TimeoutSec 15; return $d.fields.j.stringValue | ConvertFrom-Json } catch { return $null }
}
$script:tagName = ''; $script:tagAt = 0
function My-Name {   # your BattleTag name (from Uquna → Overwatch), to know which Play of the Game is yours
  if ($script:tagName -or (NowMs) - $script:tagAt -lt 600000) { return $script:tagName }
  $script:tagAt = NowMs; $o = Get-Value 'hub.ow'; if ($o -and $o.tag) { $script:tagName = ([string]$o.tag).Split('#')[0].ToUpperInvariant() }
  return $script:tagName
}

# ---------- Uquna's AI (Google Gemini, the key you added in Uquna; it's in your cloud as hub.aikey) ----------
$script:aiKey = $null; $script:models = $null
function Get-AiKey {
  if ($script:aiKey) { return $script:aiKey }
  $t = Get-Token; if (-not $t) { throw 'Not logged in.' }
  try { $d = Invoke-RestMethod -Uri (FsUrl $t 'hub~2eaikey') -Headers @{ Authorization = "Bearer $($t.it)" } -TimeoutSec 15 } catch { throw 'No AI key in Uquna yet: add it in Uquna (Settings - AI assistant).' }
  $k = $d.fields.j.stringValue | ConvertFrom-Json; if (-not $k) { throw 'No AI key in Uquna yet: add it in Uquna (Settings - AI assistant).' }
  $script:aiKey = $k; return $k
}
function Get-Models {
  if ($script:models) { return $script:models }
  $key = Get-AiKey; $names = @()
  try { $names = (Invoke-RestMethod -Uri "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=$key" -TimeoutSec 20).models | Where-Object { $_.supportedGenerationMethods -contains 'generateContent' } | ForEach-Object { $_.name -replace '^models/', '' } } catch { }
  $flash = $names | Where-Object { $_ -match '^gemini-(\d+(\.\d+)?)-flash$' } | Sort-Object { [double]([regex]::Match($_, '\d+(\.\d+)?').Value) } -Descending
  $more = $names | Where-Object { $_ -match 'flash' -and $_ -notmatch 'image|tts|audio|live|lite|thinking|exp' -and $flash -notcontains $_ }
  $script:models = @($flash) + @($more) + @('gemini-flash-latest', 'gemini-2.5-flash') | Select-Object -Unique
  return $script:models
}
function Ask-Ai([string]$prompt, $images) {
  $key = Get-AiKey
  $parts = New-Object System.Collections.ArrayList; [void]$parts.Add(@{ text = $prompt })
  foreach ($img in $images) { [void]$parts.Add(@{ inline_data = @{ mime_type = 'image/jpeg'; data = [Convert]::ToBase64String([byte[]]$img) } }) }
  $body = @{ contents = @(@{ role = 'user'; parts = $parts.ToArray() }); generationConfig = @{ temperature = 0.1; responseMimeType = 'application/json' } } | ConvertTo-Json -Depth 8 -Compress
  $last = $null
  foreach ($model in (Get-Models | Select-Object -First 5)) {
    try { $r = Invoke-RestMethod -Method Post -Uri "https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=$key" -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 90
      $txt = ($r.candidates[0].content.parts | ForEach-Object { $_.text }) -join ''
      return ($txt -replace '^\s*```json|```\s*$', '') | ConvertFrom-Json }
    catch { $last = $_.Exception.Message; Log "AI $model failed: $last"; if ($last -match 'API key|API_KEY|PERMISSION_DENIED|\(403\)') { break } }
  }
  throw "Uquna's AI didn't answer ($last)"
}

if ($TestImage) { $bytes = [IO.File]::ReadAllBytes($TestImage); Send-Shot $bytes; return }

# ---------- screen ----------
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Windows.Forms; using System.Drawing;
public class UqOverlay : Form {   // a see-through panel on top of the game: no focus, clicks go through to the game
  public UqOverlay() { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; StartPosition = FormStartPosition.Manual; BackColor = Color.FromArgb(22, 12, 14); Opacity = 0.9; }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { CreateParams cp = base.CreateParams; cp.ExStyle |= 0x80000 | 0x20 | 0x8 | 0x80 | 0x08000000; return cp; } }
}
public class UqHot : Form {
  [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr h, int id, uint mod, uint vk);
  [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static uint ForegroundPid() { uint p; GetWindowThreadProcessId(GetForegroundWindow(), out p); return p; }
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
  public static bool TabDown() { return (GetAsyncKeyState(0x09) & 0x8000) != 0; }   // only the Tab key (the scoreboard), nothing else
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public static void RecordThat() {   // Xbox Game Bar: Win + Alt + G = save the last 30 seconds
    keybd_event(0x5B, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x47, 0, 0, UIntPtr.Zero);
    keybd_event(0x47, 0, 2, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero); keybd_event(0x5B, 0, 2, UIntPtr.Zero); }
  public event EventHandler Pressed;
  public bool Ok;
  public UqHot(uint vk) { ShowInTaskbar = false; WindowState = FormWindowState.Minimized; FormBorderStyle = FormBorderStyle.FixedToolWindow; Ok = RegisterHotKey(Handle, 1, 0x4000, vk); }
  protected override void SetVisibleCore(bool v) { base.SetVisibleCore(false); }
  protected override void WndProc(ref Message m) { if (m.Msg == 0x0312 && Pressed != null) Pressed(this, EventArgs.Empty); base.WndProc(ref m); }
  protected override void OnFormClosed(FormClosedEventArgs e) { UnregisterHotKey(Handle, 1); base.OnFormClosed(e); }
}
'@
# ---------- fullscreen: the classic screenshot is black for fullscreen games, so then it uses DXGI Desktop Duplication (like OBS) ----------
$script:dupOk = $false; $script:useDup = $false
try { Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Drawing; using System.Drawing.Imaging;
// Fullscreen-proof screenshots: DXGI Desktop Duplication (what OBS display capture uses). Plain COM calls through the vtables.
public static class UqDup {
  [DllImport("d3d11.dll")] static extern int D3D11CreateDevice(IntPtr adapter, int driverType, IntPtr software, uint flags, IntPtr levels, uint numLevels, uint sdk, out IntPtr device, out int level, out IntPtr context);
  [DllImport("dxgi.dll")] static extern int CreateDXGIFactory1(ref Guid iid, out IntPtr factory);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int QIFn(IntPtr self, ref Guid iid, out IntPtr obj);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate uint ReleaseFn(IntPtr self);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int EnumFn(IntPtr self, uint index, out IntPtr item);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int GetDescFn(IntPtr self, IntPtr desc);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DuplicateFn(IntPtr self, IntPtr device, out IntPtr dup);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int AcquireFn(IntPtr self, uint timeout, IntPtr info, out IntPtr resource);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int ReleaseFrameFn(IntPtr self);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int CreateTexFn(IntPtr self, IntPtr desc, IntPtr init, out IntPtr tex);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate void CopyFn(IntPtr self, IntPtr dst, IntPtr src);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int MapFn(IntPtr self, IntPtr res, uint sub, int type, uint flags, IntPtr mapped);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate void UnmapFn(IntPtr self, IntPtr res, uint sub);
  static Guid IID_Factory1 = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
  static Guid IID_Output1 = new Guid("00cddea8-939b-4b83-a340-a685226666cc");
  static Guid IID_Tex2D = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c");
  static Delegate Fn(IntPtr obj, int slot, Type t) { IntPtr vt = Marshal.ReadIntPtr(obj); return Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(vt, slot * IntPtr.Size), t); }
  static void Rel(ref IntPtr p) { if (p != IntPtr.Zero) { ((ReleaseFn)Fn(p, 2, typeof(ReleaseFn)))(p); p = IntPtr.Zero; } }
  static IntPtr dev, ctx, dup, staging; static int w, h; static string key = ""; static Bitmap last;
  public static string LastError = "";
  public static void Reset() { Rel(ref staging); Rel(ref dup); Rel(ref ctx); Rel(ref dev); key = ""; }
  static bool Init(int left, int top, int right, int bottom) {
    Reset(); IntPtr factory; Guid gf = IID_Factory1;
    int hr = CreateDXGIFactory1(ref gf, out factory); if (hr < 0) { LastError = "CreateDXGIFactory1 " + hr.ToString("X"); return false; }
    IntPtr desc = Marshal.AllocHGlobal(256);
    try {
      for (uint a = 0; dup == IntPtr.Zero; a++) {
        IntPtr adapter; if (((EnumFn)Fn(factory, 7, typeof(EnumFn)))(factory, a, out adapter) < 0) break;   // IDXGIFactory::EnumAdapters
        for (uint o = 0; dup == IntPtr.Zero; o++) {
          IntPtr output; if (((EnumFn)Fn(adapter, 7, typeof(EnumFn)))(adapter, o, out output) < 0) break;   // IDXGIAdapter::EnumOutputs
          ((GetDescFn)Fn(output, 7, typeof(GetDescFn)))(output, desc);                                     // IDXGIOutput::GetDesc
          int l = Marshal.ReadInt32(desc, 64), t = Marshal.ReadInt32(desc, 68), r = Marshal.ReadInt32(desc, 72), b = Marshal.ReadInt32(desc, 76);
          if (l == left && t == top && r == right && b == bottom) {
            int lvl; hr = D3D11CreateDevice(adapter, 0, IntPtr.Zero, 0x20, IntPtr.Zero, 0, 7, out dev, out lvl, out ctx);
            if (hr < 0) { LastError = "D3D11CreateDevice " + hr.ToString("X"); }
            else { IntPtr o1; Guid g1 = IID_Output1; hr = ((QIFn)Fn(output, 0, typeof(QIFn)))(output, ref g1, out o1);
              if (hr < 0) LastError = "IDXGIOutput1 " + hr.ToString("X");
              else { hr = ((DuplicateFn)Fn(o1, 22, typeof(DuplicateFn)))(o1, dev, out dup); Rel(ref o1);   // IDXGIOutput1::DuplicateOutput
                if (hr < 0) { LastError = "DuplicateOutput " + hr.ToString("X"); dup = IntPtr.Zero; } else { w = r - l; h = b - t; } } }
          }
          Rel(ref output);
        }
        Rel(ref adapter);
      }
    } finally { Marshal.FreeHGlobal(desc); Rel(ref factory); }
    if (dup == IntPtr.Zero) { if (LastError == "") LastError = "screen not found"; Reset(); return false; }
    int[] td = new int[] { w, h, 1, 1, 87, 1, 0, 3, 0, 0x20000, 0 };   // D3D11_TEXTURE2D_DESC: BGRA8, staging, CPU read
    IntPtr p = Marshal.AllocHGlobal(44); Marshal.Copy(td, 0, p, 11);
    hr = ((CreateTexFn)Fn(dev, 5, typeof(CreateTexFn)))(dev, p, IntPtr.Zero, out staging); Marshal.FreeHGlobal(p);   // ID3D11Device::CreateTexture2D
    if (hr < 0) { LastError = "CreateTexture2D " + hr.ToString("X"); Reset(); return false; }
    key = left + "," + top + "," + right + "," + bottom; LastError = ""; return true;
  }
  // a copy of that screen right now, or null (LastError says why)
  public static Bitmap Grab(int left, int top, int right, int bottom) {
    string k = left + "," + top + "," + right + "," + bottom;
    if (key != k && !Init(left, top, right, bottom)) return null;
    IntPtr info = Marshal.AllocHGlobal(128), res = IntPtr.Zero;
    try {
      int hr = ((AcquireFn)Fn(dup, 8, typeof(AcquireFn)))(dup, 250, info, out res);   // IDXGIOutputDuplication::AcquireNextFrame
      if (hr == unchecked((int)0x887A0027)) { res = IntPtr.Zero; return last != null ? (Bitmap)last.Clone() : null; }   // nothing changed on screen
      if (hr < 0) { res = IntPtr.Zero; LastError = "AcquireNextFrame " + hr.ToString("X"); Reset(); return null; }
      IntPtr tex; Guid gt = IID_Tex2D;
      if (((QIFn)Fn(res, 0, typeof(QIFn)))(res, ref gt, out tex) < 0) { LastError = "no texture"; return null; }
      ((CopyFn)Fn(ctx, 47, typeof(CopyFn)))(ctx, staging, tex); Rel(ref tex);   // ID3D11DeviceContext::CopyResource
      IntPtr mapped = Marshal.AllocHGlobal(32);
      try {
        hr = ((MapFn)Fn(ctx, 14, typeof(MapFn)))(ctx, staging, 0, 1, 0, mapped);   // Map (read)
        if (hr < 0) { LastError = "Map " + hr.ToString("X"); return null; }
        IntPtr data = Marshal.ReadIntPtr(mapped); int pitch = Marshal.ReadInt32(mapped, IntPtr.Size);
        Bitmap bmp = new Bitmap(w, h, PixelFormat.Format32bppRgb);
        BitmapData bd = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppRgb);
        byte[] row = new byte[w * 4];
        for (int y = 0; y < h; y++) { Marshal.Copy(new IntPtr(data.ToInt64() + (long)y * pitch), row, 0, w * 4); Marshal.Copy(row, 0, new IntPtr(bd.Scan0.ToInt64() + (long)y * bd.Stride), w * 4); }
        bmp.UnlockBits(bd);
        ((UnmapFn)Fn(ctx, 15, typeof(UnmapFn)))(ctx, staging, 0);
        if (last != null) last.Dispose(); last = (Bitmap)bmp.Clone();
        return bmp;
      } finally { Marshal.FreeHGlobal(mapped); }
    } finally { if (res != IntPtr.Zero) { Rel(ref res); ((ReleaseFrameFn)Fn(dup, 14, typeof(ReleaseFrameFn)))(dup); } Marshal.FreeHGlobal(info); }
  }
}
'@; $script:dupOk = $true } catch { Log "fullscreen capture not available: $($_.Exception.Message)" }
function Sig($bmp) {   # 64 spots across the picture: a quick fingerprint, and whether it's all (almost) black
  $sb = New-Object System.Text.StringBuilder; $black = $true
  for ($i = 1; $i -le 8; $i++) { for ($j = 1; $j -le 8; $j++) { $c = $bmp.GetPixel([int]($bmp.Width * $i / 9), [int]($bmp.Height * $j / 9)); [void]$sb.Append($c.ToArgb()).Append(','); if (($c.R + $c.G + $c.B) -gt 36) { $black = $false } } }
  return @{ s = $sb.ToString(); black = $black }
}
function Is-Black($bmp) { (Sig $bmp).black }
$script:lastSig = ''; $script:same = 0
function Grab-Dup($b) { try { $d = [UqDup]::Grab($b.Left, $b.Top, $b.Right, $b.Bottom); if (-not $d -and [UqDup]::LastError) { Log "fullscreen capture: $([UqDup]::LastError)" }; return $d } catch { Log "fullscreen capture failed: $($_.Exception.Message)"; $script:dupOk = $false; return $null } }
function Grab-Screen {
  $h = [UqHot]::GetForegroundWindow()
  $scr = if ($h -ne [IntPtr]::Zero) { [System.Windows.Forms.Screen]::FromHandle($h) } else { [System.Windows.Forms.Screen]::PrimaryScreen }
  $b = $scr.Bounds
  if ($script:useDup -and $script:dupOk) { $d = Grab-Dup $b; if ($d) { return $d } }
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $g.Dispose()
  if ($script:dupOk -and -not $script:useDup) {
    $sg = Sig $bmp; if ($sg.s -eq $script:lastSig) { $script:same++ } else { $script:same = 0 }; $script:lastSig = $sg.s
    if ($sg.black -or $script:same -ge 5) {   # black, or the very same picture for 10 seconds: Overwatch is probably in fullscreen
      $script:same = 0; $d = Grab-Dup $b
      if ($d) { $ds = Sig $d
        if (-not $ds.black -and $ds.s -ne $sg.s) { $script:useDup = $true; Log 'fullscreen detected: switched to DXGI capture'; $bmp.Dispose(); return $d }
        $d.Dispose() } }
  }
  return $bmp
}
function To-Jpeg($bmp, [int]$maxW = 1920) {   # under ~600 KB so it fits in one cloud document
  $w = [Math]::Min($maxW, $bmp.Width); $hh = [int]($bmp.Height * $w / $bmp.Width)
  $small = New-Object System.Drawing.Bitmap $bmp, $w, $hh
  $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
  foreach ($q in 80, 65, 50, 40) {
    $p = New-Object System.Drawing.Imaging.EncoderParameters 1
    $p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$q)
    $ms = New-Object System.IO.MemoryStream; $small.Save($ms, $enc, $p); $bytes = $ms.ToArray(); $ms.Dispose()
    if ($bytes.Length -lt 600KB) { break }
  }
  $small.Dispose(); return $bytes
}

# ---------- Windows' own text reader (OCR) to notice the scoreboard and the result screen ----------
$script:ocr = $null
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics, ContentType = WindowsRuntime]
  $script:asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  $script:ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if (-not $script:ocr) { $script:ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language 'en-US')) }
} catch { Log "OCR not available: $($_.Exception.Message)" }
function Await($op, [Type]$type) { $task = $script:asTask.MakeGenericMethod($type).Invoke($null, @($op)); [void]$task.Wait(15000); return $task.Result }
function Read-Text($bmp) {
  if (-not $script:ocr) { return '' }
  $w = 1280; $hh = [int]($bmp.Height * $w / $bmp.Width); $small = New-Object System.Drawing.Bitmap $bmp, $w, $hh
  $ms = New-Object System.IO.MemoryStream; $small.Save($ms, [System.Drawing.Imaging.ImageFormat]::Bmp); $small.Dispose(); $ms.Position = 0
  try { $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
    $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $sb = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $res = Await ($script:ocr.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
    return ([string]$res.Text).ToUpperInvariant() }
  finally { $ms.Dispose() }
}
# maps (loading screen → your record there + a tip). Also any map from your own matches.
$MapNames = @('Antarctic Peninsula', 'Busan', 'Ilios', 'Lijiang Tower', 'Nepal', 'Oasis', 'Samoa', 'Circuit Royal', 'Dorado', 'Havana', 'Junkertown', 'Rialto', 'Route 66', 'Shambali Monastery', 'Watchpoint: Gibraltar',
  'Blizzard World', 'Eichenwalde', 'Hollywood', 'King''s Row', 'Midtown', 'Numbani', 'Paraiso', 'Colosseo', 'Esperanca', 'New Queen Street', 'Runasapi', 'New Junk City', 'Suravasa', 'Aatlis', 'Hanaoka',
  'Throne of Anubis', 'Temple of Anubis', 'Hanamura', 'Volskaya Industries', 'Horizon Lunar Colony', 'Paris', 'Petra', 'Black Forest', 'Castillo', 'Ecopoint: Antarctica', 'Necropolis', 'Kanezaka', 'Malevento', 'Chateau Guillard')
function Plain([string]$t) { $n = $t.Normalize([Text.NormalizationForm]::FormD); (-join ($n.ToCharArray() | Where-Object { [Globalization.CharUnicodeInfo]::GetUnicodeCategory($_) -ne 'NonSpacingMark' })).ToUpperInvariant() -replace '[^A-Z0-9 ]', ' ' -replace '\s+', ' ' }
$script:plainMaps = @{}
function Find-Map([string]$t) {
  $p = ' ' + (Plain $t) + ' '
  $names = @($MapNames) + @($script:hist | Where-Object { $_.map } | ForEach-Object { [string]$_.map }) | Select-Object -Unique
  foreach ($n in ($names | Sort-Object { $_.Length } -Descending)) { if (-not $script:plainMaps.ContainsKey($n)) { $script:plainMaps[$n] = ' ' + (Plain $n).Trim() + ' ' }
    $k = $script:plainMaps[$n]; if ($k.Trim().Length -ge 4 -and $p.Contains($k)) { return $n } }
  return $null
}
# what's on screen: 'history' (match list), 'result' (VICTORY / DEFEAT / DRAW), 'tab' (scoreboard) or ''
function Screen-Kind([string]$t) {
  if (-not $t) { return '' }
  if ($t -match 'PLAY OF THE GAME') { return 'potg' }
  $res = ([regex]::Matches($t, '\b(VICTORY|DEFEAT|DRAW)\b')).Count
  if ($t -match 'RESETS EVERY PATCH' -or $res -ge 3) { return 'history' }
  $cols = ([regex]::Matches($t, '\b(DMG|MIT|ELIMS?|ELIMINATIONS|ASSISTS|DEATHS|DAMAGE|HEALING|MITIGATED)\b')).Count
  if ($cols -ge 3 -or ($t -match '\bDMG\b' -and $t -match '\bMIT\b')) { return 'tab' }
  if ($t -match '\bRANK\b' -and $t -match '\b(BRONZE|SILVER|GOLD|PLATINUM|EMERALD|DIAMOND|MASTER|GRANDMASTER|CHAMPION)\b' -and $t -match '%') { return 'rank' }
  if ($res -ge 1 -and $res -le 2 -and $t.Length -lt 1500 -and $t -notmatch 'POSE|EMOTE|SPRAY|HIGHLIGHT|GALLERY|SHOP|STORE|BATTLE PASS|CHALLENGE|ENEMIES|EVENT|CAREER PROFILE') { return 'result' }   # the big banner (a menu with those words doesn't count)
  if ($t -match 'COMPETITIVE POINTS') { return 'points' }
  if ($t.Length -lt 600 -and (Find-Map $t)) { return 'map' }   # a loading screen shows the map's name big
  return ''
}

# ---------- one match at a time ----------
$script:tabs = New-Object System.Collections.ArrayList   # @{ at; jpg } scoreboard pictures this match (newest last)
$script:adviceAt = 0; $script:rankAt = 0; $script:bedDone = @{}; $script:vals = @{};
$script:lastResult = 0; $script:lastHistory = 0; $script:lastMatch = $null; $script:potgAt = 0; $script:clipAt = 0; $script:lastPoints = 0; $script:session = New-Object System.Collections.ArrayList; $script:lastOw = 0; $script:summed = $true
$Prompt = 'Overwatch screenshots of ONE match: the result screen (VICTORY / DEFEAT / DRAW) and, if there are more, scoreboards (Tab) from that match, oldest first. On a scoreboard "me" is the highlighted row. Reply JSON only: {"map":string|null,"mode":"quickplay"|"competitive"|"arcade"|"stadium"|"other"|null,"ranked":true|false,"fmt":"6v6"|"5v5"|"2v2v2"|null,"queue":"open"|"role"|null,"label":string|null (mode as shown),"result":"win"|"loss"|"draw"|null,"score":"2-1"|null,"time":"12:34"|null (match time on the newest scoreboard),"heroes":["Moira","Ana"] (my hero on each scoreboard, in order, no repeats),"team":["name"] (the other players on MY team on the newest scoreboard, not me),"e":number|null,"a":number|null,"d":number|null,"dmg":number|null,"heal":number|null,"mit":number|null (my stats on the newest scoreboard),"review":null or (ONLY when a scoreboard is included) {"grade":"A"|"B"|"C"|"D"|"E" (how well I played my hero for the match length, my role and both teams; A = great),"summary":"max 15 words","good":["max 2 things, short"],"improve":["max 2 things: specific and doable next game, short"]} (be honest and fair; judge only what the scoreboard shows: stats per minute for that hero, deaths, hero choice against the enemy team, not aim or positioning)}. Use null when not shown.'
# ---------- background work: the AI and uploads run beside the screen watcher, so nothing on screen is missed while waiting ----------
$script:jobs = New-Object System.Collections.ArrayList; $script:pool = $null
function Open-Pool {
  $iss = [System.Management.Automation.Runspaces.InitialSessionState]::CreateDefault()
  foreach ($n in 'NowMs', 'Log', 'Save-Auth', 'Load-Auth', 'Get-Token', 'FsUrl', 'DocId', 'Send-Shot', 'Save-Item', 'Get-Items', 'Save-Match', 'Save-Value', 'Get-Value', 'Get-AiKey', 'Get-Models', 'Ask-Ai') {
    $iss.Commands.Add((New-Object System.Management.Automation.Runspaces.SessionStateFunctionEntry $n, (Get-Item "function:$n").Definition)) }
  foreach ($v in 'FBKey', 'Docs', 'Dir', 'AuthFile', 'LogFile', 'DryRun') { $iss.Variables.Add((New-Object System.Management.Automation.Runspaces.SessionStateVariableEntry $v, (Get-Variable $v -ValueOnly), '')) }
  $script:pool = [System.Management.Automation.Runspaces.RunspaceFactory]::CreateRunspacePool(1, 3, $iss, $Host); $script:pool.Open()
}
function Start-Bg([scriptblock]$work, [object[]]$argList, [scriptblock]$done, $ctx) {
  $ps = [PowerShell]::Create(); $ps.RunspacePool = $script:pool; [void]$ps.AddScript('$ErrorActionPreference = ''Stop''; & {' + $work.ToString() + '} @args')
  foreach ($a in $argList) { [void]$ps.AddArgument($a) }
  [void]$script:jobs.Add(@{ ps = $ps; h = $ps.BeginInvoke(); done = $done; ctx = $ctx; at = (NowMs) })
}
function Poll-Bg {   # on the screen watcher's thread: finish what the background did (toasts, overlay, saving)
  for ($i = $script:jobs.Count - 1; $i -ge 0; $i--) {
    $jb = $script:jobs[$i]
    if (-not $jb.h.IsCompleted) { if ((NowMs) - $jb.at -gt 180000) { $script:jobs.RemoveAt($i); try { $jb.ps.Stop(); $jb.ps.Dispose() } catch { }; Log 'background job timed out' }; continue }
    $script:jobs.RemoveAt($i); $out = $null; $err = $null
    try { $r = $jb.ps.EndInvoke($jb.h); if ($r -and $r.Count) { $out = $r[$r.Count - 1] }; if ($jb.ps.Streams.Error.Count) { $err = $jb.ps.Streams.Error[0].ToString() } } catch { $err = $_.Exception.InnerException.Message; if (-not $err) { $err = $_.Exception.Message } }
    $jb.ps.Dispose()
    if ($jb.done) { try { & $jb.done $out $err $jb.ctx } catch { Log "after background job: $($_.Exception.Message)" } }
  }
}
function Save-Bg($m) { Start-Bg { param($m) Save-Match $m } @(, $m) { param($r, $err, $ctx) if ($err) { Log "save failed: $err"; Tip 'Uquna: match not saved' $err 'Warning' } } $null }

$script:doneIds = @{}
function Begin-Match([byte[]]$resultJpg, [string]$ocrResult) {   # right away: a match with the result Windows read; the AI fills in the rest in the background
  $now = NowMs; $imgs = New-Object 'System.Collections.Generic.List[byte[]]'; $imgs.Add($resultJpg)
  $recent = @($script:tabs | Where-Object { $now - $_.at -lt 25 * 60000 })   # only this match's scoreboards
  $from = [Math]::Max(0, $recent.Count - 3); for ($i = $from; $i -lt $recent.Count; $i++) { $imgs.Add([byte[]]$recent[$i].jpg) }
  $lastTab = $recent | Select-Object -Last 1
  $res = if ($ocrResult -match 'VICTORY') { 'win' } elseif ($ocrResult -match 'DEFEAT') { 'loss' } elseif ($ocrResult -match 'DRAW') { 'draw' } else { '' }
  $m = [ordered]@{ id = 'pa' + [Convert]::ToString($now, 16); at = $now; map = ''; label = ''; mode = ''; ranked = $false; fmt = ''; six = $false; queue = ''
    result = $res; score = ''; dur = 0; src = 'pc'; auto = $true; created = $now }
  if ($script:curMap -and $now - $script:curAt -lt 40 * 60000) { $m.map = $script:curMap; if ($script:curMode) { $m.mode = $script:curMode } }
  $script:curMap = ''; $script:curMode = ''
  Log ("match ended: {0}, {1} scoreboard picture(s){2}" -f $(if ($res) { $res } else { 'result?' }), ($imgs.Count - 1), $(if ($m.map) { ', map ' + $m.map } else { '' }))
  [void]$script:session.Add($m); $script:summed = $false; $script:tabs.Clear(); $script:lastMatch = $m
  Start-Bg { param($p, $imgs) Ask-Ai $p $imgs } @($Prompt, $imgs) { param($j, $err, $ctx) Finish-Match $ctx.m $j $ctx.tabAt $err } @{ m = $m; tabAt = $(if ($lastTab) { $lastTab.at } else { 0 }) }
  return $m
}
$script:keyWarned = $false
function Finish-Match($m, $j, $tabAt, $err) {
  if (-not $err) { Log ("AI read the match: map {0}, heroes {1}, stats {2}" -f $(if ($j -and $j.map) { $j.map } else { '-' }), $(if ($j -and $j.heroes) { @($j.heroes) -join '/' } else { '-' }), $(if ($j -and $null -ne $j.d) { 'yes' } else { 'no' })) }
  if ($err) { Log "read failed: $err"
    if ($err -match 'No AI key' -and -not $script:keyWarned) { $script:keyWarned = $true; Tip 'Uquna: add your AI key' 'Matches are saved with just the result until Uquna has an AI key (Uquna → Settings → AI assistant).' 'Warning' } }
  if ($j) {
    if ($j.result) { $m.result = [string]$j.result }
    if ($j.time -match '(\d+):(\d\d)' -and $tabAt) { $m.dur = [int]$matches[1] * 60 + [int]$matches[2] + [int](($m.at - $tabAt) / 1000) }
    if ($j.mode -and $j.mode -ne 'other') { $mm = @{ quickplay = 'qp'; competitive = 'comp' }[[string]$j.mode]; $m.mode = $(if ($mm) { $mm } else { [string]$j.mode }) }
    if ($j.map) { $m.map = [string]$j.map }; if ($j.label) { $m.label = [string]$j.label }; $m.ranked = [bool]$j.ranked
    if ($j.fmt) { $m.fmt = [string]$j.fmt; $m.six = ($j.fmt -eq '6v6') }; if ($j.queue) { $m.queue = [string]$j.queue }; if ($j.score) { $m.score = [string]$j.score }
    if ($j.heroes) { $m.heroes = @($j.heroes | Where-Object { $_ }); if ($m.heroes.Count) { $m.hero = $m.heroes[-1] } }
    if ($j.team) { $m.team = @($j.team | Where-Object { $_ } | Select-Object -First 6) }
    foreach ($f in 'e', 'a', 'd', 'dmg', 'heal', 'mit') { if ($null -ne $j.$f) { $m[$(if ($f -eq 'e') { 'k' } else { $f })] = [double]$j.$f } }
    if ($j.review -and $j.review.grade -and $null -ne $j.d) { $m.review = [ordered]@{ grade = ([string]$j.review.grade).Substring(0, 1).ToUpper(); summary = [string]$j.review.summary
      good = @($j.review.good | Where-Object { $_ } | Select-Object -First 2); improve = @($j.review.improve | Where-Object { $_ } | Select-Object -First 2) } }
  }
  $script:doneIds[$m.id] = $true; Save-Bg $m; $script:hist = @($script:hist) + @([pscustomobject]$m)
  Log ("match: {0} {1} {2}" -f $m.map, $m.mode, $m.result); After-Match $m; try { Push-Log } catch { }
}

if ($DryRun) { return }   # (testing: everything above is defined, no window)

# ---------- the tray app ----------
function Show-Login {
  $f = New-Object System.Windows.Forms.Form; $f.Text = 'Uquna for Overwatch'; $f.Size = New-Object System.Drawing.Size 360, 260; $f.StartPosition = 'CenterScreen'; $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false; $f.TopMost = $true
  $l = New-Object System.Windows.Forms.Label; $l.Text = "Log in with your Uquna email and password`n(the same as in Uquna / Workout)."; $l.SetBounds(16, 12, 320, 36); $f.Controls.Add($l)
  $e = New-Object System.Windows.Forms.TextBox; $e.SetBounds(16, 56, 312, 24); $f.Controls.Add($e)
  $p = New-Object System.Windows.Forms.TextBox; $p.SetBounds(16, 92, 312, 24); $p.UseSystemPasswordChar = $true; $f.Controls.Add($p)
  $msg = New-Object System.Windows.Forms.Label; $msg.SetBounds(16, 124, 320, 34); $msg.ForeColor = 'Firebrick'; $f.Controls.Add($msg)
  $b = New-Object System.Windows.Forms.Button; $b.Text = 'Log in'; $b.SetBounds(228, 166, 100, 30); $f.Controls.Add($b); $f.AcceptButton = $b
  $script:loginOk = $false
  $b.Add_Click({ try { Login $e.Text.Trim() $p.Text | Out-Null; $script:loginOk = $true; $f.Close() } catch { $msg.Text = $_.Exception.Message } })
  [void]$f.ShowDialog(); return $script:loginOk
}
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'Uquna for Overwatch.lnk'
$SetFile = Join-Path $Dir 'settings.json'
$script:set = @{ clips = $true; advice = $true; tilt = $true; bed = $true; gains = $true; review = $true; summary = $true; maptip = $true; patch = $true; limit = $true }
if (Test-Path $SetFile) { try { $o = Get-Content $SetFile -Raw | ConvertFrom-Json; foreach ($k in @($script:set.Keys)) { if ($null -ne $o.$k) { $script:set[$k] = [bool]$o.$k } } } catch { } }
function Save-Settings { $script:set | ConvertTo-Json | Set-Content $SetFile -Encoding UTF8 }
function Set-Startup([bool]$on) {
  if (-not $on) { Remove-Item $startup -ErrorAction SilentlyContinue; return }
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut($startup); $s.TargetPath = 'powershell.exe'
  $s.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`""; $s.WorkingDirectory = $PSScriptRoot; $s.Save()
}
# only one copy at a time
$mutex = New-Object System.Threading.Mutex($false, 'UqunaOverwatchHelper')
if (-not $mutex.WaitOne(0)) { if ($Check) { Write-Host ''; Write-Host '  Uquna for Overwatch is already running (its icon is in the tray, next to the clock).' -ForegroundColor Green; Start-Sleep 4 }; return }

if (-not (Load-Auth)) { if (-not (Show-Login)) { if ($Check) { Write-Host '  Not logged in, so it did not start.' -ForegroundColor Yellow; exit 1 }; return }; try { Set-Startup $true } catch { } }   # first time: start with Windows from now on
if ($Check) {   # started from the batch file: everything loaded fine, now run it in the background and make sure it keeps running
  Write-Host '  Loaded ✓  Checking your login...'
  try { $tk = Get-Token; if (-not $tk) { throw 'not logged in' }; Write-Host "  Logged in as $($tk.email) ✓" } catch { Write-Host "  Login problem: $($_.Exception.Message)" -ForegroundColor Red; exit 1 }
  Write-Host "  Screen reading: $(if ($script:ocr) { $script:ocr.RecognizerLanguage.DisplayName + ' ✓' } else { 'MISSING (matches can only be sent with F9)' })"
  $mutex.ReleaseMutex(); $mutex.Dispose()
  $pr = Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`"" -WindowStyle Hidden -PassThru
  Write-Host '  Starting in the background...'; Start-Sleep -Seconds 10
  if ($pr.HasExited) { Write-Host ''; Write-Host '  It stopped right after starting. Last lines of its log:' -ForegroundColor Red; if (Test-Path $LogFile) { Get-Content $LogFile -Tail 12 | ForEach-Object { Write-Host "   $_" } }; exit 1 }
  Write-Host ''; Write-Host '  Running ✓  Its icon is in the tray next to the clock (maybe under the ^ arrow).' -ForegroundColor Green
  Write-Host '  This window closes by itself. It also starts with Windows from now on.'; Start-Sleep -Seconds 6; exit 0
}

$icon = New-Object System.Windows.Forms.NotifyIcon
$icon.Icon = [System.Drawing.SystemIcons]::Application
$ico = Join-Path $PSScriptRoot 'uquna.ico'; if (Test-Path $ico) { $icon.Icon = New-Object System.Drawing.Icon $ico }
$icon.Text = 'Uquna for Overwatch: recording your matches'; $icon.Visible = $true
function Tip([string]$title, [string]$text, $kind = 'Info') { $icon.ShowBalloonTip(4000, $title, $text, [System.Windows.Forms.ToolTipIcon]::$kind) }
function ResText($m) { switch ($m.result) { 'win' { 'Victory' } 'loss' { 'Defeat' } 'draw' { 'Draw' } default { 'Match' } } }

function Cached([string]$key, [int]$minutes = 30) {   # Uquna values (Gamer Gains settings, bedtime), fetched now and then
  $c = $script:vals[$key]; if ($c -and (NowMs) - $c.at -lt $minutes * 60000) { return $c.v }
  $v = Get-Value $key; $script:vals[$key] = @{ at = (NowMs); v = $v }; return $v
}
# ---------- 🧠 team check overlay ----------
$script:ov = $null; $script:ovTimer = New-Object System.Windows.Forms.Timer; $script:ovTimer.Interval = 16000
$script:ovTimer.add_Tick({ $script:ovTimer.Stop(); if ($script:ov) { $script:ov.Hide() } })
function Show-Overlay($lines) {   # lines: @{ t = text; strike = bool; c = 'good'|'bad'|'muted'|'' ; big = bool }
  if (-not $script:ov) { $script:ov = New-Object UqOverlay }
  $f = $script:ov; $f.SuspendLayout(); $f.Controls.Clear()
  $y = 10; $w = 380
  foreach ($l in $lines) {
    $lb = New-Object System.Windows.Forms.Label; $lb.AutoSize = $false; $lb.Width = $w - 24; $lb.Left = 12; $lb.Top = $y
    $style = [System.Drawing.FontStyle]::Regular; if ($l.strike) { $style = $style -bor [System.Drawing.FontStyle]::Strikeout }; if ($l.big) { $style = $style -bor [System.Drawing.FontStyle]::Bold }
    $lb.Font = New-Object System.Drawing.Font 'Segoe UI', $(if ($l.big) { 11 } else { 10 }), $style
    $lb.ForeColor = switch ($l.c) { 'good' { [System.Drawing.Color]::FromArgb(74, 222, 128) } 'bad' { [System.Drawing.Color]::FromArgb(248, 113, 113) } 'muted' { [System.Drawing.Color]::FromArgb(184, 169, 171) } 'accent' { [System.Drawing.Color]::FromArgb(255, 106, 43) } default { [System.Drawing.Color]::White } }
    $lb.BackColor = [System.Drawing.Color]::Transparent; $lb.Text = $l.t
    $sz = [System.Windows.Forms.TextRenderer]::MeasureText($l.t, $lb.Font, (New-Object System.Drawing.Size ($w - 24), 1000), [System.Windows.Forms.TextFormatFlags]::WordBreak)
    $lb.Height = $sz.Height + 2; $f.Controls.Add($lb); $y += $lb.Height + 3
  }
  $h = [UqHot]::GetForegroundWindow(); $scr = if ($h -ne [IntPtr]::Zero) { [System.Windows.Forms.Screen]::FromHandle($h) } else { [System.Windows.Forms.Screen]::PrimaryScreen }
  $f.Size = New-Object System.Drawing.Size $w, ($y + 8); $f.Location = New-Object System.Drawing.Point ($scr.Bounds.Right - $w - 24), ($scr.Bounds.Top + 90)
  $f.ResumeLayout(); $f.Show(); $f.TopMost = $true; $script:ovTimer.Stop(); $script:ovTimer.Start()
}
$AdvicePrompt = 'Overwatch scoreboard (Tab) screenshot. My row is highlighted. Read the heroes of MY team and the ENEMY team. Then, as a strong Overwatch coach for the current game, judge the matchup: which heroes on MY team are weak against this enemy team or don''t fit my team, and whether MY hero is a good pick (if not, up to 2 heroes to swap to). Keep reasons very short. Reply JSON only: {"mine":["Ana",...],"enemy":["Winston",...],"me":"Ana","meOk":true|false,"swaps":[{"hero":"Cassidy","why":"max 6 words"}],"weak":[{"hero":"Widowmaker","why":"max 6 words"}],"tip":"max 12 words"}'
$script:advBusy = $false
function Team-Advice([byte[]]$jpg) {
  if ($script:advBusy) { return }; $script:advBusy = $true
  Start-Bg { param($p, $jpg) Ask-Ai $p @(, $jpg) } @($AdvicePrompt, $jpg) { param($j, $err, $ctx) $script:advBusy = $false; if ($err) { Log "advice failed: $err" } elseif ($j) { Show-Advice $j } } $null
}
function Show-Advice($j) {
  if (-not $j.mine) { return }
  $L = New-Object System.Collections.ArrayList
  [void]$L.Add(@{ t = 'Uquna · team check'; c = 'accent'; big = $true })
  $weak = @($j.weak | Where-Object { $_.hero })
  foreach ($w in $weak) { [void]$L.Add(@{ t = ('{0}' -f $w.hero); strike = $true; c = 'bad' }); [void]$L.Add(@{ t = ('   ' + $w.why); c = 'muted' }) }
  if (-not $weak.Count) { [void]$L.Add(@{ t = '✓ Your team looks fine against this one'; c = 'good' }) }
  if ($j.me) { if ($j.meOk -eq $false -and $j.swaps) { [void]$L.Add(@{ t = ('You ({0}): swap to {1}' -f $j.me, (($j.swaps | ForEach-Object { $_.hero }) -join ' or ')); c = 'accent' })
      foreach ($sw in $j.swaps) { [void]$L.Add(@{ t = ('   {0}: {1}' -f $sw.hero, $sw.why); c = 'muted' }) } }
    else { [void]$L.Add(@{ t = ('You ({0}): good pick ✓' -f $j.me); c = 'good' }) } }
  if ($j.tip) { [void]$L.Add(@{ t = ('💡 ' + $j.tip); c = '' }) }
  [void]$L.Add(@{ t = ('vs ' + (($j.enemy | Select-Object -First 6) -join ', ')); c = 'muted' })
  Show-Overlay $L; Log ("advice: weak={0} me={1} ok={2}" -f (($weak | ForEach-Object { $_.hero }) -join '/'), $j.me, $j.meOk)
}
# ---------- 📝 your match review on screen (same panel as the team check) ----------
function Show-Review($m) {
  $r = $m.review; $col = switch ($r.grade) { 'A' { 'good' } 'B' { 'good' } 'C' { '' } default { 'bad' } }
  $L = New-Object System.Collections.ArrayList
  [void]$L.Add(@{ t = ('Uquna · your match: grade {0}' -f $r.grade); c = 'accent'; big = $true })
  if ($r.summary) { [void]$L.Add(@{ t = $r.summary; c = $col }) }
  foreach ($g in $r.good) { [void]$L.Add(@{ t = ('✓ ' + $g); c = 'good' }) }
  foreach ($g in $r.improve) { [void]$L.Add(@{ t = ('→ ' + $g); c = '' }) }
  if ($null -ne $m.d) { [void]$L.Add(@{ t = ('{0} · {1}/{2}/{3}{4}' -f $(if ($m.hero) { $m.hero } else { 'you' }), $m.k, $m.a, $m.d, $(if ($m.dmg) { ' · ' + [Math]::Round($m.dmg) + ' dmg' } else { '' })); c = 'muted' }) }
  Show-Overlay $L
}
# ---------- after a match: Gamer Gains, tilt guard ----------
function After-Match($m) {
  $msg = @()
  if ($m.map) { $msg += $m.map }; if ($m.hero) { $msg += $m.hero }; if ($null -ne $m.d) { $msg += ('{0}/{1}/{2}' -f $m.k, $m.a, $m.d) }
  if ($script:set.gains) { $g = Cached 'hub.owgains' 60
    if ($g -and $g.on -ne $false) { $pd = if ($null -ne $g.perDeath) { [double]$g.perDeath } else { 2 }; $pl = if ($null -ne $g.perLoss) { [double]$g.perLoss } else { 10 }; $pw = if ($null -ne $g.perWin) { [double]$g.perWin } else { 0 }
      $reps = [Math]::Round($(if ($null -ne $m.d) { $m.d * $pd } else { 0 }) + $(if ($m.result -eq 'loss') { $pl } else { 0 }) - $(if ($m.result -eq 'win') { $pw } else { 0 }))
      if ($reps -gt 0) { $msg += ('💪 +{0} {1}' -f $reps, $(if ($g.ex) { ([string]$g.ex).ToLower() } else { 'hammer curls' })) } } }
  $title = '{0} saved to Uquna ✓' -f (ResText $m)
  if ($m.review) { $title = '{0} · grade {1}' -f (ResText $m), $m.review.grade; if ($m.review.improve.Count) { $msg += ('Next game: ' + $m.review.improve[0]) } }
  if ($m.review -and $script:set.review) { try { Show-Review $m } catch { Log "review panel: $($_.Exception.Message)" } }
  if ($script:set.tilt) { $n = 0; for ($i = $script:session.Count - 1; $i -ge 0 -and $script:session[$i].result -eq 'loss'; $i--) { $n++ }
    if ($n -ge 3 -and ($n - 3) % 2 -eq 0) { $title = "$n losses in a row 🧘"; $msg = @('Maybe take a short break: drink some water, stretch, then queue again.') + $msg } }
  Tip $title ($msg -join ' · ')
}
# ---------- 🌙 school-night reminder (Uquna works out when you should stop from tomorrow's first lesson) ----------
function Bed-Check {
  if (-not $script:set.bed) { return }
  $b = Cached 'hub.owbed' 30; if (-not $b -or $b.none -or $b.on -eq $false -or -not $b.last) { return }
  $now = Get-Date; $day = [datetime]::ParseExact([string]$b.d, 'yyyy-MM-dd', $null)
  foreach ($k in 'last', 'bed') { $t = [string]$b.$k; if ($t -notmatch '^(\d\d):(\d\d)$') { continue }
    $at = $day.AddHours([int]$matches[1]).AddMinutes([int]$matches[2]); if ([int]$matches[1] -lt 12) { $at = $at.AddDays(1) }   # 00:30 = after midnight, the night before school
    $key = "$($b.d)-$k"
    if ($now -ge $at -and $now -lt $at.AddHours(3) -and -not $script:bedDone[$key]) { $script:bedDone[$key] = $true
      if ($k -eq 'last') { Tip '🌙 School tomorrow' ("School starts at {0}. Time for your last game, bed around {1}." -f $b.school, $b.bed) }
      else { Tip '🌙 Bedtime' ("It's {0}: time to stop and sleep (school at {1})." -f $b.bed, $b.school) } } }
}

# ---------- 🗂️ your earlier matches (for map records and patch notes), loaded from Uquna now and then ----------
$script:hist = @(); $script:histAt = 0
function Load-History { $script:histAt = NowMs; Start-Bg { Get-Items 'hub.owmatches' } @() { param($r, $err) if ($err) { Log "history load: $err" } elseif ($r) { $script:hist = @($r); Log "history: $($script:hist.Count) matches" } } $null }
function Top-Heroes([int]$n = 8) { @($script:hist | ForEach-Object { if ($_.heroes) { $_.heroes | ForEach-Object { if ($_ -is [string]) { $_ } elseif ($_.hero) { [string]$_.hero } } } elseif ($_.hero) { [string]$_.hero } } | Where-Object { $_ } | ForEach-Object { (Get-Culture).TextInfo.ToTitleCase($_.ToLower()) } | Group-Object | Sort-Object Count -Descending | Select-Object -First $n | ForEach-Object { $_.Name }) }

# ---------- 🗺️ map tip: your record on this map + one tip, while it loads ----------
$script:mapAt = @{}; $script:mapTips = @{}
function Map-Tip([string]$map) {
  $pm = Plain $map; $l = @($script:hist | Where-Object { $_.map -and (Plain ([string]$_.map)) -eq $pm })
  $w = @($l | Where-Object { $_.result -eq 'win' }).Count; $lo = @($l | Where-Object { $_.result -eq 'loss' }).Count
  $G = 'A', 'B', 'C', 'D', 'E'; $gr = @($l | Where-Object { $_.review -and $G -contains $_.review.grade } | ForEach-Object { 4 - [array]::IndexOf($G, [string]$_.review.grade) })
  $avg = if ($gr.Count) { $G[4 - [int][Math]::Round(($gr | Measure-Object -Average).Average)] } else { $null }
  $heroes = @($l | ForEach-Object { if ($_.hero) { [string]$_.hero } } | Group-Object | Sort-Object Count -Descending | Select-Object -First 2 | ForEach-Object { $_.Name })
  $rec = if ($l.Count) { '{0}W {1}L here{2}{3}' -f $w, $lo, $(if ($avg) { " · average grade $avg" } else { '' }), $(if ($heroes.Count) { ' · you play ' + ($heroes -join ', ') } else { '' }) } else { 'Your first logged match here' }
  $L = New-Object System.Collections.ArrayList
  [void]$L.Add(@{ t = "Uquna · $map"; c = 'accent'; big = $true }); [void]$L.Add(@{ t = $rec; c = $(if ($w + $lo -ge 3) { if ($w -gt $lo) { 'good' } elseif ($lo -gt $w) { 'bad' } else { '' } } else { 'muted' }) })
  $day = (Get-Date).ToString('yyyy-MM-dd'); $cached = $script:mapTips["$pm|$day"]
  if ($cached) { [void]$L.Add(@{ t = '💡 ' + $cached; c = '' }); Show-Overlay $L; return }
  Show-Overlay $L
  $ctx = "Overwatch map: $map. My record there: $rec. My most played heroes overall: $((Top-Heroes 6) -join ', ')."
  Start-Bg { param($c) Ask-Ai ($c + ' Give ONE short, concrete tip (max 18 words) for doing better on this map with my heroes. Reply JSON only: {"tip":"..."}') @() } @(, $ctx) {
    param($j, $err, $x) if ($err -or -not $j -or -not $j.tip) { return }
    $script:mapTips[$x.key] = [string]$j.tip; [void]$x.L.Add(@{ t = '💡 ' + [string]$j.tip; c = '' }); Show-Overlay $x.L } @{ key = "$pm|$day"; L = $L }
}

# ---------- ⏱️ playtime: real minutes with Overwatch running, per day (Uquna shows it; warns at your weekly limit) ----------
$script:play = @{}; $script:playTick = 0; $script:playSaved = 0; $script:limitWarn = @{}
function Week-Minutes { $d = (Get-Date).Date; $mon = $d.AddDays(-(([int]$d.DayOfWeek + 6) % 7)); $sum = 0.0
  for ($i = 0; $i -lt 7; $i++) { $k = $mon.AddDays($i).ToString('yyyy-MM-dd'); if ($script:play.ContainsKey($k)) { $sum += [double]$script:play[$k] } }; return $sum }
function Track-Play([long]$now, [bool]$running) {
  if ($running -and $script:playTick) { $k = (Get-Date).ToString('yyyy-MM-dd'); $add = [Math]::Min(10000, $now - $script:playTick) / 60000.0; $script:play[$k] = [double]$(if ($script:play.ContainsKey($k)) { $script:play[$k] } else { 0 }) + $add; $script:sessMin += $add }
  $script:playTick = $(if ($running) { $now } else { 0 })
  if ($now - $script:playSaved -gt 600000 -and $script:play.Count) { $script:playSaved = $now
    $keep = @{}; $cut = (Get-Date).AddDays(-60).ToString('yyyy-MM-dd'); foreach ($k in $script:play.Keys) { if ($k -ge $cut) { $keep[$k] = [Math]::Round([double]$script:play[$k], 1) } }; $script:play = $keep
    Start-Bg { param($d) Save-Value 'hub.owplay' @{ days = $d; at = (NowMs) } } @(, $keep.Clone()) { param($r, $err) if ($err) { Log "playtime: $err" } } $null }
  if ($running -and $script:set.limit) { $lim = Cached 'hub.owlimit' 30
    if ($lim -and $lim.on -ne $false -and [double]$lim.hours -gt 0) { $wk = (Week-Minutes) / 60; $h = [double]$lim.hours; $wkKey = (Get-Date).Date.AddDays(-(([int](Get-Date).DayOfWeek + 6) % 7)).ToString('yyyy-MM-dd')
      if ($wk -ge $h) { $hr = [int][Math]::Floor($wk); if ($script:limitWarn["$wkKey-over-$hr"] -ne $true) { $script:limitWarn["$wkKey-over-$hr"] = $true; Tip '⏱️ Weekly limit reached' ("{0:0.#} h of Overwatch this week (your limit: {1} h). Time for something else?" -f $wk, $h) 'Warning' } }
      elseif ($wk -ge 0.8 * $h -and $script:limitWarn["$wkKey-80"] -ne $true) { $script:limitWarn["$wkKey-80"] = $true; Tip '⏱️ Almost at your weekly limit' ("{0:0.#} of {1} h this week." -f $wk, $h) } } }
}
function Load-Play { Start-Bg { Get-Value 'hub.owplay' } @() { param($o, $err) if ($o -and $o.days) { foreach ($p in $o.days.PSObject.Properties) { $v = [double]$p.Value; if (-not $script:play.ContainsKey($p.Name) -or $script:play[$p.Name] -lt $v) { $script:play[$p.Name] = $v } } } } $null }

# ---------- 🌙 evening summary: when you stop, one review of the whole session ----------
$script:sessMin = 0.0
function End-Session {
  $list = @($script:session); $mins = [Math]::Round($script:sessMin); $script:summed = $true; $script:session.Clear(); $script:sessMin = 0.0
  $w = @($list | Where-Object { $_.result -eq 'win' }).Count; $l = @($list | Where-Object { $_.result -eq 'loss' }).Count
  $basic = '{0} game{4} · {1}W {2}L{3}' -f $list.Count, $w, $l, $(if ($mins) { " · $mins min" } else { '' }), $(if ($list.Count -eq 1) { '' } else { 's' })
  if ($list.Count -lt 2 -or -not $script:set.summary) { Tip 'Overwatch session saved to Uquna' $basic; return }
  $rows = @($list | ForEach-Object { [ordered]@{ map = $_.map; mode = $_.mode; fmt = $_.fmt; result = $_.result; heroes = $_.heroes; k = $_.k; d = $_.d; a = $_.a; dmg = $_.dmg; heal = $_.heal; grade = $(if ($_.review) { $_.review.grade }); improve = $(if ($_.review) { $_.review.improve }); rank = $_.rank } })
  $se = [ordered]@{ id = 'se' + [Convert]::ToString([long]$list[0].at, 16); start = [long]$list[0].at; end = [long]$list[-1].at; games = $list.Count; w = $w; l = $l; d = @($list | Where-Object { $_.result -eq 'draw' }).Count; mins = $mins; src = 'pc' }
  Start-Bg { param($se, $rows)
    $goals = $null; try { $goals = Get-Value 'hub.owgoals' } catch { }
    $p = 'My Overwatch session tonight, match by match (JSON): ' + ($rows | ConvertTo-Json -Compress -Depth 5) + $(if ($goals) { ' My goals: ' + ($goals | ConvertTo-Json -Compress -Depth 5) } else { '' }) +
      ' As my coach, look for patterns across the whole session (not single matches). Be honest, kind and concrete. Reply JSON only: {"headline":"max 14 words","good":["max 2, short"],"focus":["max 2 patterns to work on, short"],"tomorrow":"one concrete plan for next session, max 20 words"}'
    try { $j = Ask-Ai $p @(); foreach ($f in 'headline', 'tomorrow') { if ($j.$f) { $se[$f] = [string]$j.$f } }; $se.good = @($j.good | Select-Object -First 2); $se.focus = @($j.focus | Select-Object -First 2) } catch { $se.err = $_.Exception.Message }
    Save-Item 'hub.owsessions' $se | Out-Null; $se
  } @($se, $rows) { param($r, $err, $basic) if ($err) { Log "session: $err" }
    $t = if ($r -and $r.headline) { [string]$r.headline } else { 'Overwatch session saved to Uquna' }
    Tip $t ($basic + $(if ($r -and $r.tomorrow) { ' · Next time: ' + $r.tomorrow } else { '' })) } $basic
}

# ---------- 📰 patch notes: once a day, only what changed for the heroes you play ----------
$script:patchAt = 0
function Check-Patch {
  if (-not $script:set.patch) { return }; $script:patchAt = NowMs
  Start-Bg { param($heroes)
    $r = Invoke-WebRequest -Uri 'https://overwatch.blizzard.com/en-us/news/patch-notes/' -UseBasicParsing -TimeoutSec 40 -UserAgent 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
    $txt = [regex]::Replace([regex]::Replace([string]$r.Content, '(?s)<(script|style)[^>]*>.*?</\1>', ' '), '<[^>]+>', ' ')
    $txt = [System.Net.WebUtility]::HtmlDecode($txt) -replace '\s+', ' '
    $m = [regex]::Match($txt, '(Overwatch[^.]{0,40}Patch[^.]{0,20}[–-][^.]{0,40}\d{4}|[A-Z][a-z]+ \d{1,2}, \d{4})'); $start = if ($m.Success) { $m.Index } else { 0 }
    $body = $txt.Substring($start, [Math]::Min(24000, $txt.Length - $start)); if ($body.Length -lt 500) { throw 'patch notes page looked empty' }
    $sha = [BitConverter]::ToString([Security.Cryptography.SHA1]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($body.Substring(0, [Math]::Min(3000, $body.Length))))) -replace '-', ''
    $old = Get-Value 'hub.owpatch'; if ($old -and $old.hash -eq $sha) { return $null }
    $j = Ask-Ai ('These are the latest Overwatch patch notes (the page may list several patches: use ONLY the newest one). I play: ' + ($heroes -join ', ') + '. Reply JSON only: {"date":"YYYY-MM-DD"|null,"title":"short","mine":[{"hero":"Ana","kind":"buff"|"nerf"|"change","change":"max 15 words"}] (only heroes I play),"general":["max 3 big changes for everyone, short"]}. Patch notes: ' + $body) @()
    $o = @{ hash = $sha; at = (NowMs); date = [string]$j.date; title = [string]$j.title; mine = @($j.mine | Where-Object { $_.hero }); general = @($j.general | Select-Object -First 3); first = -not $old }
    Save-Value 'hub.owpatch' $o; $o
  } @(, @(Top-Heroes 10)) { param($o, $err) if ($err) { Log "patch notes: $err"; return }; if (-not $o) { return }
    Log "patch notes: $($o.title) ($(@($o.mine).Count) for your heroes)"
    if (-not $o.first) { Tip ('📰 New Overwatch patch' + $(if ($o.title) { ': ' + $o.title } else { '' })) $(if (@($o.mine).Count) { (@($o.mine) | Select-Object -First 3 | ForEach-Object { '{0} {1}: {2}' -f $(if ($_.kind -eq 'buff') { '⬆' } elseif ($_.kind -eq 'nerf') { '⬇' } else { '↔' }), $_.hero, $_.change }) -join ' · ' } else { 'Nothing for your heroes. Details in Uquna.' }) } } $null
}

function Keep-Tab($bmp, [long]$now, [string]$how) {   # a picture of the scoreboard: your hero and stats for this match
  $last = $script:tabs | Select-Object -Last 1
  if ($last -and $now - $last.at -gt 25 * 60000) { $script:tabs.Clear(); $last = $null }   # a match you left before the end: start fresh
  if ($last -and $now - $last.at -lt 20000) { $last.jpg = To-Jpeg $bmp; $last.at = $now }   # still the same look at the scoreboard: keep the newest
  else { [void]$script:tabs.Add(@{ at = $now; jpg = (To-Jpeg $bmp) }); if ($script:tabs.Count -gt 8) { $script:tabs.RemoveAt(0) }; Log "scoreboard kept ($how, $($script:tabs.Count) this match)" }
  if ($script:set.advice -and $now - $script:lastResult -gt 60000 -and ($script:adviceAt -lt $script:lastResult -or $now - $script:adviceAt -gt 150000)) {
    $script:adviceAt = $now; try { Team-Advice ($script:tabs[$script:tabs.Count - 1].jpg) } catch { Log "advice failed: $($_.Exception.Message)" } }
}
# holding Tab in Overwatch = the scoreboard is open: take its picture (checked 6 times a second, only that one key)
$script:tabSince = 0; $script:tabShot = 0; $script:owPids = @()
function Tab-Watch {
  if (-not $script:owPids.Count -or $script:busy) { $script:tabSince = 0; return }
  $now = NowMs
  if (-not [UqHot]::TabDown() -or $script:owPids -notcontains [int][UqHot]::ForegroundPid()) { $script:tabSince = 0; return }
  if (-not $script:tabSince) { $script:tabSince = $now; return }
  if ($now - $script:tabSince -ge 450 -and $now - $script:tabShot -gt 6000) {
    $script:tabShot = $now; $script:busy = $true
    try { $bmp = Grab-Screen; try { Keep-Tab $bmp $now 'Tab key' } finally { $bmp.Dispose() } } catch { Log "scoreboard: $($_.Exception.Message)" }
    $script:busy = $false }
}
# what the loading screen said: this match's map and mode
$script:curMap = ''; $script:curMode = ''; $script:curAt = 0
function Note-Match([string]$txt, [long]$now) {
  $mp = Find-Map $txt; if (-not $mp) { return }
  if ($mp -ne $script:curMap) { Log "loading screen: $mp" }
  $script:curMap = $mp; $script:curAt = $now
  $t = $txt.ToUpperInvariant()
  $m = if ($t -match 'STADIUM') { 'stadium' } elseif ($t -match 'COMPETITIVE|RANKED') { 'comp' } elseif ($t -match 'QUICK ?PLAY|UNRANKED') { 'qp' } elseif ($t -match 'ARCADE') { 'arcade' } else { '' }
  if ($m) { $script:curMode = $m }
}

$script:busy = $false; $script:seenLog = 0; $script:sampleLog = 0; $script:owState = ''; $script:logPush = 0
function Push-Log {   # the latest log lines to Uquna, so you can see what the helper does from your phone
  $script:logPush = NowMs; if (-not (Test-Path $LogFile)) { return }
  $lines = @(Get-Content $LogFile -Tail 60 | ForEach-Object { [string]$_ }); Start-Bg { param($l, $v) Save-Value 'hub.owpclog' @{ at = (NowMs); v = $v; lines = $l } } @($lines, $Version) { param($r, $err) } $null
}
function Watch {   # every 2 seconds
  Poll-Bg
  if ($script:busy) { return }
  $ow = Get-Process -Name 'Overwatch*' -ErrorAction SilentlyContinue
  $now = NowMs
  try { Track-Play $now ([bool]$ow) } catch { Log "playtime: $($_.Exception.Message)" }
  if (-not $ow) { $script:owPids = @() }
  if (-not $ow -and $script:owState) { $script:owState = ''; Log 'Overwatch closed'; try { Push-Log } catch { } }
  if (-not $ow) {   # not playing: 15 minutes after you stop, the evening summary
    if (-not $script:summed -and $script:lastOw -and $now - $script:lastOw -gt 15 * 60000 -and $script:session.Count) { try { End-Session } catch { Log "session: $($_.Exception.Message)" } }
    return }
  if ($now - $script:histAt -gt 3 * 3600000) { Load-History }
  $script:lastOw = $now; $script:owPids = @($ow | ForEach-Object { [int]$_.Id })
  $front = [bool]($ow | Where-Object { $_.Id -eq [UqHot]::ForegroundPid() })
  $state = $(if ($front) { 'on screen' } else { 'running in the background' }); if ($state -ne $script:owState) { $script:owState = $state; Log "Overwatch $state (capture: $(if ($script:useDup) { 'fullscreen' } else { 'normal' }), screen reading: $([bool]$script:ocr))" }
  if ($now - $script:logPush -gt 300000) { try { Push-Log } catch { } }
  try { Bed-Check } catch { }
  if ($script:clipAt -and $now -ge $script:clipAt) {   # your Play of the Game just finished playing: save the clip
    $script:clipAt = 0; try { [UqHot]::RecordThat(); Log 'potg clip: Win+Alt+G' } catch { Log "clip failed: $($_.Exception.Message)" } }
  if (-not ($ow | Where-Object { $_.Id -eq [UqHot]::ForegroundPid() })) { return }   # only while Overwatch is on screen
  $script:busy = $true
  try {
    $bmp = Grab-Screen
    try { $txt = Read-Text $bmp; $kind = Screen-Kind $txt
      $snip = ($txt -replace '\s+', ' '); if ($snip.Length -gt 90) { $snip = $snip.Substring(0, 90) }
      if (($kind -or $txt -match 'VICTORY|DEFEAT|DRAW|PLAY OF THE GAME|\bDMG\b') -and $now - $script:seenLog -gt 4000) { $script:seenLog = $now; Log ("seen: {0} ({1} chars) {2}" -f $(if ($kind) { $kind } else { 'nothing' }), $txt.Length, $snip) }
      elseif ($now - $script:sampleLog -gt 60000) { $script:sampleLog = $now; Log ("screen: {0} chars read{1}" -f $txt.Length, $(if ($snip) { ': ' + $snip } else { ' (nothing readable)' })) }
      if ($kind -eq 'tab') { Keep-Tab $bmp $now 'read' }
      elseif ($kind -eq 'rank' -and $script:lastMatch -and $now - $script:lastMatch.at -lt 240000 -and $now - $script:rankAt -gt 60000 -and -not $script:lastMatch.rank) {
        $script:rankAt = $now
        Start-Bg { param($jpg) Ask-Ai 'Overwatch competitive rank screen after a match. Reply JSON only: {"rank":"Gold 2"|null (division and tier now),"progress":number|null (percent toward the next tier now),"change":number|null (percent gained this match, negative if lost),"role":"tank"|"damage"|"support"|"open"|null}' @(, $jpg) } @(, (To-Jpeg $bmp)) {
          param($j, $err, $lm) if ($err) { Log "rank failed: $err"; return }
          if ($j -and $j.rank) { $lm.rank = [string]$j.rank; if ($null -ne $j.progress) { $lm.prog = [int]$j.progress }; if ($null -ne $j.change) { $lm.change = [int]$j.change }; if ($j.role) { $lm.rrole = [string]$j.role }
            if (-not $lm.mode) { $lm.mode = 'comp' }; if ($script:doneIds[$lm.id]) { Save-Bg $lm }; Log "rank: $($j.rank) $($j.progress)% ($($j.change))" } } $script:lastMatch
      }
      elseif ($kind -eq 'result' -and $now - $script:lastResult -gt 120000) {
        $script:lastResult = $now; $jpg = To-Jpeg $bmp
        try { [void](Begin-Match $jpg $txt) }
        catch { Log "save failed: $($_.Exception.Message)"; Tip 'Uquna: match not saved' $_.Exception.Message 'Warning' }
      }
      elseif ($kind -eq 'potg' -and $now - $script:potgAt -gt 90000) {
        $script:potgAt = $now; $me = My-Name
        $mine = $me -and ($txt -replace '[^A-Z0-9 ]', ' ') -match ('\b' + [regex]::Escape($me) + '\b')
        Log "potg seen (mine: $mine, name: $me)"
        if ($mine) {
          if ($script:set.clips) { $script:clipAt = $now + 14000 }   # a Play of the Game is about 12 seconds
          $lm = $script:lastMatch
          if ($lm -and $now - $lm.at -lt 300000) { $lm.potg = $true; if ($script:doneIds[$lm.id]) { Save-Bg $lm } }   # not read yet? it's saved with the 🏆 when it is
          Tip '🏆 Your Play of the Game!' $(if ($script:set.clips) { 'Saving the clip with Xbox Game Bar (Videos\Captures).' } else { 'Marked on the match in Uquna.' })
        }
      }
      elseif ($kind -eq 'points' -and $now - $script:lastPoints -gt 300000) {   # your Competitive Points balance is on screen: keep Uquna's count right
        $script:lastPoints = $now
        Start-Bg { param($jpg, $now)
          $j = Ask-Ai 'Overwatch screenshot. Reply JSON only: {"cp":number|null (Competitive Points balance shown, not Legacy),"legacy":number|null (Legacy Competitive Points balance if shown)}. null when not shown.' @(, $jpg)
          if ($j -and ($null -ne $j.cp -or $null -ne $j.legacy)) { $o = Get-Value 'hub.owcp'; if (-not $o) { $o = [pscustomobject]@{} }
            $h = @{}; $o.PSObject.Properties | ForEach-Object { $h[$_.Name] = $_.Value }
            if ($null -ne $j.cp) { $h.balance = [int]$j.cp; $h.at = $now }; if ($null -ne $j.legacy) { $h.legacy = [int]$j.legacy }
            Save-Value 'hub.owcp' $h; "points: $($j.cp) legacy $($j.legacy)" } } @((To-Jpeg $bmp), $now) { param($r, $err) Log $(if ($err) { "points failed: $err" } else { "$r" }) } $null
      }
      elseif ($kind -eq 'map' -and $now - $script:lastResult -gt 90000) {
        Note-Match $txt $now
        $mp = Find-Map $txt; $pm = Plain $mp
        if ($script:set.maptip -and $mp -and $now - [long]$(if ($script:mapAt[$pm]) { $script:mapAt[$pm] } else { 0 }) -gt 8 * 60000) { $script:mapAt[$pm] = $now; Log "map: $mp"; try { Map-Tip $mp } catch { Log "map tip: $($_.Exception.Message)" } }
      }
      elseif ($kind -eq 'history' -and $now - $script:lastHistory -gt 300000) {   # you opened your match history: let Uquna fill in lengths and scores
        $script:lastHistory = $now; Start-Bg { param($b) Send-Shot $b } @(, (To-Jpeg $bmp)) { param($r, $err) Log $(if ($err) { "history failed: $err" } else { 'history sent' }) } $null
      }
    } finally { $bmp.Dispose() }
  } catch { Log "watch: $($_.Exception.Message)" }
  $script:busy = $false
}

$hot = New-Object UqHot 0x78   # F9: send what's on screen by hand
$hot.add_Pressed({
  if ($script:busy) { return }; $script:busy = $true
  try { $bmp = Grab-Screen; $kind = Screen-Kind (Read-Text $bmp); $jpg = To-Jpeg $bmp; $bmp.Dispose(); [System.Media.SystemSounds]::Asterisk.Play()
    if ($kind -eq 'tab') { [void]$script:tabs.Add(@{ at = (NowMs); jpg = $jpg }); Tip 'Scoreboard kept ✓' 'Your stats go to Uquna with the match when it ends.' }
    else { Start-Bg { param($b) Send-Shot $b } @(, $jpg) { param($r, $err) if ($err) { Tip 'Uquna: not sent' $err 'Warning' } else { Tip 'Sent to Uquna ✓' 'Uquna reads it the next time you open Overwatch there.' } } $null } }
  catch { Tip 'Uquna: not sent' $_.Exception.Message 'Warning'; [System.Media.SystemSounds]::Hand.Play() }
  $script:busy = $false
})

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$hdr = $menu.Items.Add("Uquna for Overwatch $Version · $((Load-Auth).email)"); $hdr.Enabled = $false
$auto = New-Object System.Windows.Forms.ToolStripMenuItem 'Start with Windows'; $auto.Checked = Test-Path $startup
$auto.add_Click({ Set-Startup (-not (Test-Path $startup)); $auto.Checked = Test-Path $startup }); [void]$menu.Items.Add($auto)
function Toggle([string]$label, [string]$key) { $it = New-Object System.Windows.Forms.ToolStripMenuItem $label; $it.Checked = $script:set[$key]; $it.Tag = $key
  $it.add_Click({ param($sender) $k = [string]$sender.Tag; $script:set[$k] = -not $script:set[$k]; $sender.Checked = $script:set[$k]; Save-Settings }); [void]$menu.Items.Add($it) }
Toggle 'Team check overlay (when you open Tab)' 'advice'
Toggle 'Match review after each match' 'review'
Toggle 'Save my Plays of the Game (Xbox Game Bar)' 'clips'
Toggle 'Gamer Gains after each match' 'gains'
Toggle 'Tilt guard (3 losses in a row)' 'tilt'
Toggle 'School-night reminder' 'bed'
Toggle 'Evening summary when you stop' 'summary'
Toggle 'Map tip on the loading screen' 'maptip'
Toggle 'Patch notes for your heroes' 'patch'
Toggle 'Weekly playtime limit warnings' 'limit'
$st = New-Object System.Windows.Forms.ToolStripMenuItem 'Run self-test'; $st.add_Click({ Self-Test $true }); [void]$menu.Items.Add($st)
$lg = New-Object System.Windows.Forms.ToolStripMenuItem 'Open log'; $lg.add_Click({ if (Test-Path $LogFile) { Start-Process notepad.exe $LogFile } }); [void]$menu.Items.Add($lg)
$out = New-Object System.Windows.Forms.ToolStripMenuItem 'Log out'; $out.add_Click({ Remove-Item $AuthFile -ErrorAction SilentlyContinue; $icon.Visible = $false; $hot.Close(); [System.Windows.Forms.Application]::Exit() }); [void]$menu.Items.Add($out)
$quit = New-Object System.Windows.Forms.ToolStripMenuItem 'Quit'; $quit.add_Click({ $icon.Visible = $false; $hot.Close(); [System.Windows.Forms.Application]::Exit() }); [void]$menu.Items.Add($quit)
$icon.ContextMenuStrip = $menu

Open-Pool
# ---------- 🔄 keep itself up to date (from Uquna's site) and tell Uquna it's running ----------
function Check-Update {
  Start-Bg { param($site, $ver, $dir)
    $r = Invoke-WebRequest -Uri ($site + 'version.txt?t=' + (NowMs)) -UseBasicParsing -TimeoutSec 20; $new = ([string]$r.Content).Trim()
    if (-not ($new -match '^\d+(\.\d+)+$') -or [version]$new -le [version]$ver) { return $null }
    $tmp = Join-Path $dir 'uquna-ow.new.ps1'
    Invoke-WebRequest -Uri ($site + 'uquna-ow.ps1?t=' + (NowMs)) -UseBasicParsing -TimeoutSec 60 -OutFile $tmp
    $tk = $null; $er = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($tmp, [ref]$tk, [ref]$er)
    if ($er.Count -or (Get-Item $tmp).Length -lt 10KB) { Remove-Item $tmp -ErrorAction SilentlyContinue; throw "update $new didn't check out" }
    return @{ ver = $new; file = $tmp }
  } @($Site, $Version, $Dir) { param($u, $err)
    if ($err) { Log "update check: $err"; return }; if (-not $u) { return }
    try { Copy-Item $u.file $PSCommandPath -Force; Remove-Item $u.file -ErrorAction SilentlyContinue; Log "updated to $($u.ver)"
      Tip "Uquna for Overwatch updated to $($u.ver) ✓" 'Restarting with the new version.'
      $icon.Visible = $false; $mutex.ReleaseMutex()
      Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`"" -WindowStyle Hidden
      $hot.Close(); [System.Windows.Forms.Application]::Exit() }
    catch { Log "update failed: $($_.Exception.Message)" } } $null
}
function Heartbeat { Start-Bg { param($v, $ocr, $f9, $cap) Save-Value 'hub.owpc' @{ v = $v; at = (NowMs); ocr = $ocr; f9 = $f9; pc = $env:COMPUTERNAME; cap = $cap } } @($Version, [bool]$script:ocr, [bool]$hot.Ok, $(if ($script:useDup) { 'fullscreen' } elseif ($script:dupOk) { 'normal' } else { 'normal-only' })) { param($r, $err) if ($err) { Log "heartbeat: $err" } } $null }
$script:lastBeat = 0; $script:lastUpd = 0
$beat = New-Object System.Windows.Forms.Timer; $beat.Interval = 60000
$beat.add_Tick({ $n = NowMs
  if ($n - $script:lastBeat -gt 30 * 60000) { $script:lastBeat = $n; Heartbeat }
  if ($n - $script:lastUpd -gt 6 * 3600000 -and -not (Get-Process -Name 'Overwatch*' -ErrorAction SilentlyContinue)) { $script:lastUpd = $n; Check-Update }
  if ($n - $script:patchAt -gt 6 * 3600000 -and $n - $script:histAt -gt 60000) { try { Check-Patch } catch { Log "patch notes: $($_.Exception.Message)" } } })   # never restarts mid-game
$beat.Start(); $script:lastBeat = NowMs; Heartbeat
Load-History; Load-Play
# ---------- 🩺 self-test: checks every part and reports to Uquna (Overwatch → Games → 🖥️ From your PC) ----------
function Self-Test([bool]$withOverlay) {
  $R = New-Object System.Collections.ArrayList
  $add = { param($name, $ok, $note) [void]$R.Add(@{ name = $name; ok = [bool]$ok; note = [string]$note }) }
  & $add 'Screen reading (Windows text recognition)' $script:ocr $(if ($script:ocr) { 'language: ' + $script:ocr.RecognizerLanguage.DisplayName } else { 'missing: Windows Settings → Time & language → Language → English → Optical character recognition' })
  try { $bmp = Grab-Screen; $sg = Sig $bmp; $txt = Read-Text $bmp; $bmp.Dispose()
    & $add 'Screenshots' (-not $sg.black) $(if ($sg.black) { 'came out black (open the self-test while the desktop or Overwatch is visible)' } elseif ($script:useDup) { 'fullscreen capture' } else { 'normal capture' })
    & $add 'Reading text on screen' ($txt.Length -gt 0) ('{0} characters read' -f $txt.Length) }
  catch { & $add 'Screenshots' $false $_.Exception.Message }
  & $add 'F9 key' $hot.Ok $(if ($hot.Ok) { '' } else { 'taken by another program' })
  & $add 'Start with Windows' (Test-Path $startup) $(if (Test-Path $startup) { '' } else { 'turn on in the tray menu' })
  $gb = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\GameDVR' -ErrorAction SilentlyContinue
  & $add 'Play of the Game clips (Game Bar)' ($gb -and $gb.HistoricalCaptureEnabled -eq 1) $(if ($gb -and $gb.HistoricalCaptureEnabled -eq 1) { '' } else { 'turn on: Windows Settings → Gaming → Captures → Record what happened' })
  if ($withOverlay) { Show-Overlay @(@{ t = 'Uquna · self-test'; c = 'accent'; big = $true }, @{ t = 'Widowmaker'; strike = $true; c = 'bad' }, @{ t = '   this is how the team check looks'; c = 'muted' }, @{ t = 'You (Ana): good pick ✓'; c = 'good' }) }
  Start-Bg { param($local, $ver)   # cloud and AI checks in the background, then everything goes to Uquna
    $out = New-Object System.Collections.ArrayList; foreach ($x in $local) { [void]$out.Add($x) }
    $t = $null; try { $t = Get-Token } catch { }
    [void]$out.Add(@{ name = 'Logged in to Uquna'; ok = [bool]$t; note = $(if ($t) { [string]$t.email } else { 'log in again: tray → Log out, then start it again' }) })
    $tag = Get-Value 'hub.ow'; [void]$out.Add(@{ name = 'BattleTag in Uquna'; ok = [bool]($tag -and $tag.tag); note = $(if ($tag -and $tag.tag) { [string]$tag.tag } else { 'link it in Uquna → Overwatch (needed for your Plays of the Game)' }) })
    try { $j = Ask-Ai 'Reply JSON only: {"ok":true}' @(); [void]$out.Add(@{ name = 'Uquna''s AI'; ok = [bool]$j.ok; note = '' }) } catch { [void]$out.Add(@{ name = 'Uquna''s AI'; ok = $false; note = $_.Exception.Message }) }
    $log = @(); if (Test-Path $LogFile) { $log = @(Get-Content $LogFile -Tail 40 | ForEach-Object { [string]$_ }) }
    Save-Value 'hub.owpctest' @{ at = (NowMs); v = $ver; results = $out.ToArray(); log = $log }
    , $out.ToArray()
  } @($R.ToArray(), $Version) { param($res, $err) if ($err) { Log "self-test: $err"; return }
    $bad = @($res | Where-Object { -not $_.ok }); Log ('self-test: {0} of {1} OK' -f ($res.Count - $bad.Count), $res.Count)
    if ($script:stShow) { Tip $(if ($bad.Count) { "Self-test: $($bad.Count) thing(s) to fix" } else { 'Self-test: everything works ✓' }) $(if ($bad.Count) { ($bad | ForEach-Object { $_.name }) -join ', ' } else { 'Details: Uquna → Overwatch → Games → From your PC.' }) } } $null
  $script:stShow = $withOverlay
}
# a quiet self-test 20 seconds after starting, so Uquna always knows how the helper is doing
$stt = New-Object System.Windows.Forms.Timer; $stt.Interval = 20000; $stt.add_Tick({ $stt.Stop(); try { Self-Test $false } catch { Log "self-test: $($_.Exception.Message)" } }); $stt.Start()
if (-not (Get-Process -Name 'Overwatch*' -ErrorAction SilentlyContinue)) { $script:lastUpd = NowMs; Check-Update }
$tabTimer = New-Object System.Windows.Forms.Timer; $tabTimer.Interval = 160; $tabTimer.add_Tick({ try { Tab-Watch } catch { } }); $tabTimer.Start()
$timer = New-Object System.Windows.Forms.Timer; $timer.Interval = 2000; $timer.add_Tick({ Watch }); $timer.Start()
Log ("started {0} · screen reading: {1} · fullscreen capture available: {2} · F9: {3} · screen {4}" -f $Version, $(if ($script:ocr) { $script:ocr.RecognizerLanguage.DisplayName } else { 'MISSING' }), $script:dupOk, $hot.Ok, [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Size)
if (-not $script:ocr) { Tip 'Uquna: can''t read the screen' 'Windows text recognition is missing. Matches won''t be saved by themselves; F9 still works.' 'Warning' }
elseif (-not $hot.Ok) { Tip 'Uquna for Overwatch is on' 'Recording your matches. (F9 is taken by another program, so F9 won''t work.)' }
else { Tip 'Uquna for Overwatch is on' 'Just play: every match is saved to Uquna. Open the scoreboard (Tab) once near the end for your stats.' }
[System.Windows.Forms.Application]::Run($hot)
