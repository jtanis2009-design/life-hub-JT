# Life Hub: what's next

## Work in progress
- **Background timer (cron-job.org)**: start the Reminders job every 30 minutes, because GitHub's own schedule skips most runs. Needed for reminders while Life Hub is closed, timetable updates, Steam hours, news and the morning plan. *Waiting for: a fine-grained GitHub token (Actions: read and write on life-hub-bank only) in a cron-job.org job that POSTs to the workflow's dispatches URL.*
- **Test on the phone**: home screen widget, step counter, Spotify login in the app, PIN sync, back-up alarms. Report anything odd.

## Improve what's there
- **Workout**
  - Per-muscle tiers on the body map with divisions, and a "rank up" pop-up like the PR one
  - Rest timer as a notification / lock screen (Android app)
  - Supplement log (creatine streak, protein shakes counted in food)
  - Deload hint also using low mood and step data
- **Uquna**: see the Uquna (Jarvis) roadmap below
- **School**: "which grade do I need?" calculator per subject; flashcards from photos with smart repeat timing before tests
- **Today**: visual day timeline (lessons, shift, gym, bus as blocks) and an evening "plan tomorrow" screen
- **Sleep**: 14-night sleep debt, weekday/weekend gap, caffeine cap
- **Mood**: patterns ("better mood after 8 h sleep / gym days"), a short breathing tool, a "Hulp nodig?" button (113, Kindertelefoon)
- **Speed and tidiness**: hide or pin apps, load less on start, fewer cards when they don't matter
- **Error bar** in every app (like Workout now), so problems show instead of freezing

## New ideas
- Rain in the next 2 hours + pollen/UV alerts
- Voice "brain dump" → to-dos and events
- Steam wishlist deals + free Epic games; anime airing calendar
- More widgets, a Quick Settings tile, app shortcuts (Android)
- Grade calculator, part-time job yearly overview (tax-return hint)

## Later
- Bank sync (Enable Banking) after turning 18
- Register a free Google developer account before Android's 2027 sideloading rules

## Garmin Forerunner 70 (WIP, wacht op het horloge)
- Hartslag en calorieën per workout uit Garmin Connect / Health Connect
- Slaap en stappen van het horloge in Sleep en Today
- Hartslag meenemen in het workout-cijfer (/10) en de review van Radiant
- Body Battery / herstel gebruiken voor de readiness en deload-tip

## Uquna (Jarvis)

### Done
- Device profiles (Phone, PC Mom, PC Dad, …) with their own voice settings
- Talking: mic, answers read out loud, conversation mode, voice/speed/language
- Memory (synced, see/edit/delete, never secrets), undo, action log
- Jarvis look (red HUD, arc-reactor orb that shows listening / thinking / speaking)
- PC control through the Jarvis server (⚙️ → PCs)

### 1. Make PC control work (next) — full plan: docs/uquna-pc-plan.md
- Add the CORS lines to Jarvis `server.py` and check the `/api/command` field name
- Test from Chrome on each PC, then from the phone app
- Android app: trust the Jarvis certificate (needs a new APK) if the phone can't connect

### 2. More tools in Life Hub
- Travel: next bus, "when do I need to leave?", follow a bus (home address per device)
- Sleep / water / caffeine: log and status ("how much sleep debt?")
- Workout: today's workout, log sets, hand big changes to Radiant
- Work: next shift, pay this month
- Overwatch: rank, last games, Gamer Gains reps owed
- Music: most played
- "Open chess" / open any Life Hub app

### 3. Uquna speaks up on its own
- Morning briefing after the alarm (lessons, bus, rain, workout, to-dos), read out on one device only
- Warnings: bus late, rain when leaving, test tomorrow, sleep debt, streak at risk
- Evening check-in: first lesson tomorrow, bedtime, alarm set?
- On/off per item and per device; daily AI limit

### 4. Phone extras (new APK)
- Home-screen widget "Talk to Uquna" and Quick Settings tile
- Briefing on the alarm screen
- Uquna as the phone's assistant app (long-press home)
- WIP: "Hey Uquna" wake word (battery / Play Protect: decide later)

### 5. PC extras (in Jarvis)
- Global hotkey and small always-on-top Uquna bubble
- Jarvis answers with Uquna's voice and memory (one brain)
- Wake PC from 5G (old iPhone at home), update after the switch to Ziggo

### 6. Later
- Garmin Forerunner 70: heart rate, sleep, Body Battery in briefings
- Patterns ("you sleep worse after energy drinks")
- Routines ("gym mode", "school mode") and quick-reply chips
