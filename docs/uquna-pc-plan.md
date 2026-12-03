# Uquna PC control: the full plan

**Goal:** you talk to Uquna (phone or PC) and it controls any of your PCs through your own Jarvis server. One brain (Uquna in Life Hub), with Jarvis acting as Uquna's "hands" on each PC.

```
Phone / PC (Life Hub → Uquna)  ──HTTPS + Tailscale + key──▶  Jarvis on Home PC / PC Mom / PC Dad
        brain: understands, remembers, confirms                hands: does the action, reports back
```

---

## Phase 0: Get Jarvis where I can work on it (you, 5 min)
Right now I can only change Life Hub. To change Jarvis I need its code.
- [ ] Put `Documents\jarvis` in a **private** GitHub repo (without `config.json` secrets, the key, the PIN or certificates: I'll add a `.gitignore` for those).
- [ ] Or connect your PC to this session (Remote Control in the Claude desktop app).

## Phase 1: Connect (first test)
**Jarvis (server.py)**
- [ ] Allow Life Hub (CORS) only from `https://jtanis2009-design.github.io`.
- [ ] New `GET /api/uquna/hello`: PC name, Jarvis version, locked or not, and the list of things it can do.
- [ ] `/api/command` answers in one fixed format: `{ ok, say, did, needs_confirm }`.

**Life Hub (Uquna)**
- [ ] ⚙️ → PCs: green/red dot per PC (online, locked, offline), checked with `hello`.
- [ ] Test button shows PC name and status.

**You:** add each PC (Tailscale address + key) on the phone and on each PC. Test in Chrome first, then the phone app.

## Phase 2: Every Jarvis feature through Uquna
Uquna asks Jarvis what it can do (`hello`), so new Jarvis features show up in Uquna by themselves.

| Group | Examples | Confirm first? |
|---|---|---|
| Apps | open / close / force close, "did you mean …?" | close and force close: yes |
| Music & media | play/pause, next, volume, Spotify | no |
| Audio | switch to headset / speakers, mic mute | no |
| Screens | monitor 1/2 on/off | no |
| Crunchyroll | play show, skip intro, next episode, fullscreen | no |
| Scenes | game mode, edit mode, bedtime | bedtime: yes |
| Typing | "type hello in Discord" | yes, shows the exact text |
| Power | lock, sleep, restart, shut down, cancel | yes (shut down/restart with a 10 s "cancel" chance) |
| Unlock | unlock with PIN | yes, **and** only from your own devices, never from a typed message the AI made up |
| Info | PC stats, GPU temp, drives, newest files | no |
| Tools | screenshot (shown in chat), send link to PC, end Discord call | end call: yes |

- [ ] "Did you mean …?" from Jarvis becomes a Yes/No card in Uquna.
- [ ] Screenshots and stats come back as a picture or a small card in the chat.

## Phase 3: Which PC?
- [ ] No PC named: the PC you're on. On the phone: the PC you used last, or the only one that's online.
- [ ] "on PC Dad: …" or "on all PCs: lock" (all PCs always asks first).
- [ ] When a PC is off or asleep: "PC Mom is offline. Wake it?" (only where Wake-on-LAN works).
- [ ] Per PC, you choose what's allowed (for example, no typing or unlock on a PC you rarely use).

## Phase 4: One brain
- [ ] Jarvis voice (Jarvis Voice app, Hey Siri) passes questions to Uquna's memory, so both know the same things.
- [ ] Jarvis uses the same voice and name, or stays "Jarvis": your choice.
- [ ] Everything Jarvis does for Uquna shows up in Uquna's action log, with the PC name.

## Phase 5: PC extras
- [ ] Global hotkey (e.g. Ctrl+Space) opens a small red Uquna bubble that is always on top, even in games.
- [ ] Jarvis notifications (render done, PC hot) also appear in Uquna and can be read out.
- [ ] Routines from Uquna: "goodnight" = bedtime scene + lock + set alarm in Life Hub.
- [ ] Wake from 5G (old iPhone at home), and update after the switch to Ziggo.

## Phase 6: Phone app (new APK, only if needed)
- [ ] Trust your Jarvis certificate in the Android app, if it can't connect.
- [ ] Widget / tile "Talk to Uquna" (also in the main roadmap).

---

## Safety rules (always)
- The Jarvis key stays on each device and never syncs or goes to the AI.
- Uquna never sees or says your PIN. Unlock is a button; Jarvis keeps the PIN.
- Only actions on Jarvis's fixed list; nothing that deletes files.
- Risky actions always show a confirm card, even in conversation mode (say "yes" or tap).
- Every action is logged: what, when, which device, which PC.

## Test checklist per phase
- [ ] Works in Chrome on that PC
- [ ] Works from another PC
- [ ] Works from the phone on Wi-Fi and on 5G (Tailscale)
- [ ] Locked PC: only power and unlock work, with a clear message
- [ ] PC off: clear "offline" message, no hanging
