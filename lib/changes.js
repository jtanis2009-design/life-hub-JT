/* ✨ What's new in Uquna. Newest first.
   When Uquna opens with a newer `v` than you last saw, you get one notification and a "What's new" card on Today.
   Every change to the app adds an entry here (v = the next number; keep it equal to the cache number in sw.js).
   app: the Android app version (LifeHubNative.version()) the update needs; older apps get a download button. */
window.UQ_CHANGES = [
  { v: 171, date: '2026-12-11', title: '🎮 Overwatch: maps and heroes', items: [
    'The PC helper (3.0.3) now reads the map and mode from the loading screen, and takes the scoreboard picture whenever you hold Tab, so matches get their map, heroes and stats.',
    'Fixed the helper’s log in Uquna (it showed “[object Object]”).'] },
  { v: 170, date: '2026-12-11', title: '🎮 Overwatch helper: clear start-up check', items: [
    'Starting the PC helper now shows a short check (login, screen reading) and says “Running ✓”, or stays open and tells you what’s wrong instead of closing silently.'] },
  { v: 169, date: '2026-12-11', title: '🎮 Overwatch helper: easier to see what it does', items: [
    'The PC helper (3.0.1) now sends its log to Uquna while you play: see it under Overwatch → Games → 🖥️ From your PC → “What the helper saw”.',
    'It recognises the end of a match more easily (VICTORY / DEFEAT with more text on screen).'] },
  { v: 168, date: '2026-12-11', title: '🏋️ Workout reviews follow your real order', items: [
    'Radiant’s review now goes through your exercises in the order you actually did them (by their times), not the order of the list. An exercise you add halfway no longer messes up the gaps between exercises.',
    'Reviews that got the order mixed up show an “Update review” button to redo them.'] },
  { v: 167, date: '2026-12-11', app: 17, title: '🎧 Your own music offline, and “how much did you eat?”', items: [
    'Music → 🎧 My music: import MP3s from your phone once and play them in Uquna without data. It keeps playing when you switch apps or lock the screen, with shuffle, repeat and controls in the notification, on the lock screen and on headphones.',
    'Food: after it fills in a food, tap ¼, ½, ¾, All, 1½ or 2× for how much you actually ate.',
    'Food search shows brands properly (“Albert Heijn” instead of “xx:albert-heijn”).'] },
  { v: 166, date: '2026-12-11', title: '🥤 Protein shake, Monster calories and drink times', items: [
    'Workout → Food → 🥤 My protein shake: put in what goes in it once (“1 scoop whey”, “300ml milk”, “1 banana”) and it adds up the calories and protein. After that, “+ Drank it” logs it in one tap.',
    'A Monster now also adds its calories to Food (about 235 kcal for one with sugar, about 10 for Ultra and Zero Sugar), from Food, the Monster app and the home-screen button. Red Bull, cola and energy drinks too.',
    'Forgot to log a drink? Set “When” before you tap it, or tap the time of a drink you already logged to change it. “In you now” and bedtime caffeine use the real time. In the Monster app, tap a can under History to change its time.'] },
  { v: 165, date: '2026-12-11', title: '🍌 Food fills itself in', items: [
    'Workout → Food → Search: just type what you ate (“banana”, “200g chicken”, “2 eggs”, “kapsalon”) and the calories, protein, carbs and fat fill in by themselves.',
    'Everyday foods fill in instantly, even offline. Otherwise it uses your saved foods, a matching product, or an AI estimate when you stop typing.',
    'You can even type only the name and tap Add. You can still change every number, and once you type a number yourself it stops filling in.'] },
  { v: 164, date: '2026-12-11', title: '💪 Workout bumps weights that are too light', items: [
    'During a workout: tick a set that was clearly too easy (3+ reps past the top of the range, or 4+ reps left) and the next sets of that exercise go up right away. You get a short message with the new weight.',
    'Between workouts: when last time was far too light, the next workout starts at a properly heavier weight instead of one small step.',
    'Fill in RIR (reps you had left) for the best result. It never goes up more than about 20% at once, and never overrides sets you already made heavier yourself.'] },
  { v: 163, date: '2026-12-11', title: '⚡ Instant switching between apps', items: [
    'Today, Travel, Workout, Uquna and Apps now open straight from the copy saved on your phone, so switching is instant again, also on a weak signal. The newest version is fetched in the background for next time.'] },
  { v: 162, date: '2026-12-11', app: 16, title: '⚡ Faster music commands and app switching', items: [
    '“pause”, “play”, “next”, “previous” and “what song is this?” now happen instantly, without waiting for the AI.',
    'When the AI does control your music, its reply comes straight away instead of after a second slow AI round.',
    'Switching between Today, Travel, Workout and the other apps is quick again on a weak signal: Uquna uses the saved copy after half a second instead of 3 seconds.'] },
  { v: 161, date: '2026-12-11', app: 16, title: '🎵 Clearer “update the app” message', items: [
    'When a question needs the newest Uquna Android app (like “what song is playing?”), Uquna now says so clearly and shows an Install button right in the chat. Your music app never needs updating for this.'] },
  { v: 160, date: '2026-12-11', app: 16, title: '✨ Uquna copes with bad signal, knows your music and plans trips', items: [
    'On a weak connection (metro, tunnel) Uquna now tries again by itself, and if it still can’t get through you get a clear message with a “Try again” button.',
    'Ask “what song is this?” or say “next song” / “pause”: Uquna sees and controls the music on your phone (Spotify and other players). The first time it asks for Notification access.',
    'Ask “how long until I’m at …?” or “how do I get to …?” from anywhere: Uquna plans the trip by bus, tram, metro and train with times and transfers.'] },
  { v: 159, date: '2026-12-11', title: '🎮 Overwatch 3.0: goals, evening summary, map tips', items: [
    'Evening summary: when you stop playing, the PC helper reviews your whole session (patterns, not single matches) and you get it as a notification, plus a plan for next time.',
    'Goals in Overwatch → Games → Insights (a rank, fewer deaths on a hero, a win rate, a grade) with progress after every match, and your hero pool: what to focus on, drop and try.',
    'On the loading screen: your record on that map and one tip. Patch notes: what changed for your heroes. Playtime this week with an optional weekly limit.',
    'The PC helper updates itself to 3.0 (nothing to download).'] },
  { v: 158, date: '2026-12-11', title: '📝 Overwatch match reviews', items: [
    'After each match (when you opened Tab) the PC helper gives a grade A–E with what went well and 1–2 tips for your next game, on screen and in Uquna.',
    'Tap a match in Overwatch → Games to see its review and how your elims, deaths, damage and healing per 10 minutes compare with your usual on that hero.',
    'Insights shows your average grade, and you can ask Uquna about your reviews.'] },
  { v: 157, date: '2026-12-11', title: '🩺 Self-test for the Overwatch PC helper', items: [
    'The PC helper (2.7, updates itself) checks every part after it starts: screen reading, screenshots, AI, login, BattleTag, F9, Game Bar clips.',
    'See the result and what to fix in Overwatch → Games → 🖥️ From your PC, with the recent log. Right-click the tray icon → Run self-test for a new one (it also shows how the team check panel looks).'] },
  { v: 156, date: '2026-12-11', title: '🎮 PC helper works in Fullscreen', items: [
    'The Overwatch PC helper (2.6) now also works with Overwatch in Fullscreen: when normal screenshots come out black or frozen, it switches to a fullscreen-proof capture by itself.',
    'It updates itself, so there’s nothing to download.'] },
  { v: 155, date: '2026-12-11', title: '🎮 Overwatch fixes + a self-updating PC helper', items: [
    'PC helper 2.5 updates itself from now on (never during a game), and Uquna shows whether it’s running: Overwatch → Games → 🖥️ From your PC.',
    'Fixed: menu screens like Victory Poses no longer count as a match, the school-night reminder works for bedtimes after midnight, and scoreboards from a match you left no longer end up on the next one.',
    'Fixed a crash in Games when a match had an empty hero, and clearer messages (“1 loss”, “Competitive Points updated”).'] },
  { v: 154, date: '2026-12-11', title: '🎮 PC helper 2.3: never misses a screen', items: [
    'The Overwatch PC helper now does its AI reading and uploading in the background, so it keeps watching the screen while a match is being read: no more missed Plays of the Game or rank screens right after a match.'] },
  { v: 153, date: '2026-12-11', title: '🎮 Overwatch insights and a team check', items: [
    'Overwatch → Games → 📊 Insights: your win rate per map, hero and mode, who you win with, your best streak and a rank progress graph after Competitive matches.',
    'PC helper 2.2: open Tab a minute into a match and a small panel crosses out weak picks on your team and suggests swaps. Plus a tilt guard, Gamer Gains after each match and a school-night reminder.',
    'Ask Uquna about Overwatch (“how did I do today?”, “what’s my best map?”), and your weekly review and Wrapped now include your Overwatch week.'] },
  { v: 152, date: '2026-12-11', title: '🏆 Plays of the Game and Competitive Points', items: [
    'PC helper 2.1 notices your Play of the Game, saves the clip with Xbox Game Bar and puts a 🏆 on that match in Uquna.',
    'New Competitive Points card on Overwatch → Weapons: your balance plus 10 per Competitive win and 5 per draw you play (you can change these), and how many wins until the variant you’re saving for.',
    'The balance corrects itself whenever the PC helper (or a screenshot) sees it on screen.'] },
  { v: 151, date: '2026-12-11', title: '🎮 Overwatch records itself (PC helper 2.0)', items: [
    'The PC helper now saves every match to Uquna by itself when VICTORY / DEFEAT / DRAW shows: no F9, and no need to open Uquna on your phone.',
    'Open the scoreboard (Tab) once near the end of a match and your hero(es), elims, assists, deaths, damage and healing come along.',
    '💪 Gamer Gains counts deaths and losses from these matches (all modes, 6v6 too) instead of Blizzard’s profile, so nothing is counted twice.',
    'It starts with Windows after the first login and shows a short session summary when you stop playing. Get it under Overwatch → Games → 🖥️ From your PC.'] },
  { v: 150, date: '2026-12-11', title: '🎮 Time per mode and hero swaps', items: [
    'Overwatch → Games shows how long you played each mode in the last 7 days (6v6 Quick Play, 2v2v2, Stadium, …) with wins, plus your total time today.',
    'Swapped heroes? Every hero you played in a match is kept (Moira → Ana). The PC app (Overwolf) also counts the minutes on each hero.',
    'New “Heroes · last 7 days” list from your logged matches.'] },
  { v: 149, date: '2026-12-11', title: '🎮 F9: send Overwatch screenshots from your PC', items: [
    'New Windows helper (no Overwolf needed): press F9 in Overwatch and the screenshot goes to Uquna, which reads it when you open Overwatch → Games.',
    'Screenshot the scoreboard (Tab) or end-of-match screen to add your hero, eliminations, assists, deaths, damage, healing and mitigation to that match.',
    'Download and steps: Overwatch → Games → 🖥️ From your PC. Tap a match to see its stats.'] },
  { v: 148, date: '2026-12-11', title: '🎮 Stadium, 6v6 and 2v2v2 matches', items: [
    'Logged Overwatch matches now tell Stadium (and Stadium Ranked) apart and show the team format, like 6v6 or 2v2v2.',
    'Today so far groups your games per mode, e.g. Quick Play 6v6 and Competitive 2v2v2 separately.'] },
  { v: 147, date: '2026-12-11', title: '🎮 Every Overwatch match, 6v6 too', items: [
    'Overwatch → Games now logs every match: map, mode, win or loss, score and length, including 6v6 Quick Play and Open Queue that Blizzard’s profile leaves out.',
    '📷 Add from screenshot: screenshot your in-game match history and Uquna reads the games (already-added ones are skipped).',
    '🖥️ New PC app (Overwolf) that sends each match to Uquna the moment it ends, with your hero, kills and deaths. Setup steps are under Games → PC app.',
    'Today so far on Profile uses these matches when you have them.'] },
  { v: 146, date: '2026-12-10', title: '🎮 Overwatch: season fix and Quick Play check', items: [
    'Fixed the season number: Blizzard now sends 2026 Season 6 as “2666”, which messed up the Seasons tab.',
    'Profile shows how many Quick Play games Blizzard has on your public profile and when that number last went up, so you can see when Blizzard is behind.'] },
  { v: 145, date: '2026-12-10', title: '🔔 Update news without opening Uquna', app: 15, items: [
    'The Android app now checks for Uquna updates about once an hour in the background and tells you right away, instead of only when you open Uquna.',
    'You won’t get the same update notification twice.',
    'Turn it off in Settings → Notifications → updates. Needs the new Android app.'] },
  { v: 144, date: '2026-12-10', title: '🎮 Overwatch: Quick Play shows up', items: [
    'Profile now opens on the mode you played last, so Quick Play games show without switching from Competitive.',
    'The Games log shows Quick Play and Competitive together by default, with a split per day.',
    'New "Today so far" card on Profile with today’s games in both modes.',
    'Shows when Blizzard last updated your profile, and warns you when it is behind (new games only show after Blizzard saves them).'] },
  { v: 143, date: '2026-12-10', title: '🎮 Overwatch: faster stats, purple Galactic', items: [
    'Galactic weapon variants are purple now, so they no longer look like Crimson Wolf.',
    'Your Overwatch stats update much sooner: when you open the app (if older than 5 minutes), when you come back to it, every 5 minutes while it is open, and hourly in the background.',
    'Loading your stats is quicker (everything is asked for at once), and ticking a weapon variant is instant.'] },
  { v: 142, date: '2026-12-10', title: '🎮 A cleaner Overwatch app', items: [
    'All six Overwatch tabs now fit on screen (no more sideways scrolling) and have icons.',
    'Profile is tidier: your BattleTag and endorsement under your name, role win rates in green or red, and a short season card that links to Seasons.',
    'Shorter explanations on Heroes, Seasons and Meta, and Meta has region and rank side by side.',
    'Weapon variant column names no longer break in half.'] },
  { v: 141, date: '2026-12-10', title: '🎮 Overwatch Season 6: Chasing Shadows', items: [
    'The Overwatch tab knows the new season: a card with what is new (Hudson, the 6v6 mini-season, balance changes) on Profile and Seasons.',
    'Seasons now show their year (2026 · Season 6) because Overwatch restarts at Season 1 every year since 2026. Old ones show as Overwatch 2 · Season 14, so they no longer mix up.',
    'Adding or importing a past season asks which year it was ("2026 S3" works in Import).',
    'Fixed the win % in the seasons summary.'] },
  { v: 140, date: '2026-12-10', title: '🎮 Overwatch update', items: [
    'New Meta tab: every hero’s win, pick and ban rate right now, for your rank (or any rank), role and region, with ⭐ on heroes you play and your best pick.',
    'Tap any hero for its file: sub-role, health, abilities, minor and major perks, and your stats next to everyone’s.',
    'Heroes now show their sub-role (like Flanker or Tactician), and the newest heroes are in.',
    'Champion rank now shows as Champion.'] },
  { v: 139, date: '2026-12-10', title: '🎨 New recolours', items: [
    'Mother Mushroom, Notoner, The Skull Frog and Beakon now have 2 recolours each to find in Wilds.',
    'Story-Oc now shows every Wilds look (Shiny, Breach, Frostbitten) on each character file, marked as only in Wilds for now.'] },
  { v: 138, date: '2026-12-10', title: '🎨 Recoloured creatures on missions', items: [
    'Creatures out on a Recon mission now show their recolour, shiny or Breach look instead of their normal sprite.'] },
  { v: 137, date: '2026-12-10', title: '🤖 Uquna sees every app and changes your alarm for real', items: [
    'Uquna can now read every app (Wilds, Hatchery, clothes, work, buses, workout and more) and change items in them. Changes happen straight away with an Undo button (switch back to "Ask me first" in Uquna ⚙️).',
    '"School alarm an hour later tomorrow" now really moves the alarm, also on the phone. "School starts at 10:30 tomorrow" moves your lessons, bus and school alarm together.',
    '🚌 "How full is the bus?" only shows up when Uquna actually saw you on a bus, no more guessing you took the planned one.',
    '🛒 Wilds shop: 6 new held items, bundles, Mystery and Sun eggs, incubators, a Shiny lure and XP. With lots of eggs the Hatchery shows them smaller so more fit.'] },
  { v: 136, date: '2026-12-09', title: '📈 Workout history and a quicker coach', items: [
    '📈 history on any exercise in a workout: your last sessions, a trend line and your best.',
    'Share a finished workout as an image (from Today or History), and see how this month compares with last month in History → Weekly.',
    'The coach now handles "make face pull 15 reps", "set bench to 60 kg", "skip this", "what\'s next", "I\'m tired" and "how was my month" instantly.',
    'The coach chips during a workout are now one-tap commands.'] },
  { v: 135, date: '2026-12-09', title: '🏋️ Easier workouts', app: 14, items: [
    'Rest timer on the lock screen now has +30 s and Skip buttons and shows your next set. 🔄 busy lets you pick from 3 swaps.',
    'With live heart rate on, rest ends by itself once your heart rate is down (tap the ❤️ to turn that off).',
    'Before a workout: a 3-tap "How do you feel?" check and a time budget (30, 45 or 60 min) that trims sets to fit.',
    'A missed workout shows up on Today with one-tap fixes, stuck lifts get advice right in the workout, and Workout offers to start when you are at the gym.'] },
  { v: 134, date: '2026-12-09', title: '🐸 Two new Wilds creatures, faster coach', items: [
    'The Skull Frog (Sewer Network) and Beakon (Beyond the Facility) from Story-Oc are now in Wilds, with their own sprites, attack and knocked-out poses.',
    'The coach remembers which Gemini model is slow for you and uses a faster one instead.',
    'A stuck Gemini answer is dropped after 15 seconds and a faster model is tried straight away.'] },
  { v: 133, date: '2026-12-09', title: '🏋️ A smarter coach', items: [
    '"Add 2 low row sets", "one more set of curls" or "remove a set from leg press" now changes the workout straight away, without waiting for Gemini.',
    'Adding an exercise without naming a day now puts it in today\'s workout, if you have one.',
    'When Gemini is slow, the coach gives up sooner and answers itself.'] },
  { v: 132, date: '2026-12-09', title: '❤️ Live heart rate in the app', app: 13, items: [
    'Live heart rate from your watch or chest strap now works right inside the Uquna app. No need to open Chrome any more.',
    'Tap ❤️ live in a rest timer. The first time, allow "Nearby devices" so Uquna can find your watch.',
    'Uquna remembers your watch and reconnects by itself if the signal drops.'] },
  { v: 131, date: '2026-12-09', title: '🥤 Way more Monster flavours', items: [
    '41 extra cans in the Monster tracker: Viking Berry, Mango Loco Zero Sugar, Lewis Hamilton Zero Sugar and more.',
    'Lots of Rehab teas, Java coffees, Hydro and Dragon Tea flavours.',
    'Old favourites that are no longer made, like Unleaded, M-80 and Killer B, so you can tick off what you once had.'] },
  { v: 130, date: '2026-12-09', title: '🧹 A cleaner Today', items: [
    'Focus mode: Today shows what matters for the morning, afternoon, evening or night. “Show all” brings back the rest',
    'Tiles you don’t use are hidden (listed in one small line), and steps and to-dos aren’t shown twice anymore',
    'Calmer look: only cards that need you get a colour, and the weather is next to the date',
    'Friendlier messages when you’re offline (the last weather stays visible), and nicer empty pages'] },
  { v: 129, date: '2026-12-09', title: '🕳️ Wilds: dungeon, weekly challenge, buddy walks', items: [
    'Daily dungeon (Battle → Trainer): 5 floors, a boss and a treasure chest, a new one every day',
    'Weekly challenge (Tasks tab): one bigger goal each week for 500 coins and a rare egg',
    'Your Buddy now walks with your real steps: it earns hearts, levels up and finds coins, cells and even eggs'] },
  { v: 128, date: '2026-12-09', title: '🏆 Trophies, Week Wrapped and At a glance', items: [
    'New Trophies app (Apps → Insights): 20 badges for school, health, money and games, each with bronze, silver and gold',
    'Week review has a Wrapped story: your week in swipeable slides, and the Sunday notification opens it',
    'New “At a glance” card at the top of Today: steps, to-dos, eggs and what’s next'] },
  { v: 127, date: '2026-12-09', app: 12, title: '🥚 Hatchery: streaks, egg weeks and history', items: [
    'Walk 5,000+ steps 7 days in a row for a rare streak egg (🔥 streak shown in the Hatchery)',
    'Egg week: one creature type hatches 3× as often, changing every Monday',
    'See everything you’ve hatched in the Hatchery',
    'Android app: a notification when an egg is ready, even when Uquna is closed, and an egg line on the home screen widget'] },
  { v: 126, date: '2026-12-09', title: '🧹 Small fixes', items: [
    'The Apps button in the bottom bar now has Wilds, Hatchery and the Fun hub',
    'Wilds tabs fit on one row, and the top bar has a proper back arrow',
    'Pop-ups now show at the top, so they don’t cover buttons',
    'The bottom bar no longer lights up Today while you’re in Settings'] },
  { v: 125, date: '2026-12-09', title: '🥚 Easier to find: Hatchery', items: [
    'Wilds’ first tab (Hunt) now has a Hatchery button showing your eggs',
    'The Wilds card on Today tells you when an egg is ready or your free egg is waiting'] },
  { v: 124, date: '2026-12-09', title: '🎮 Fun hub and tidier Settings', items: [
    'New Fun hub (Apps → Fun): all your games in one place, with what’s waiting in each (eggs, reports, raids)',
    'Settings is now a short menu of sections, with a search box, instead of one long page',
    'New Games section in Settings: game sounds and whether new eggs warm up by themselves'] },
  { v: 123, date: '2026-12-09', title: '🥚 New: Hatchery', items: [
    'A new mini game (Apps → Fun → Hatchery): walk to hatch mystery eggs; you only see what’s inside when it hatches',
    'Put eggs in incubators, take a free egg every day and a better one on a 10,000-step day',
    'Wilds has fewer tabs now: Hunt, Team, Battle, Tasks, Shop (with small sub-tabs)'] },
  { v: 122, date: '2026-12-09', title: '🌟 Wilds: shiny and rare looks', items: [
    'About 1 in 300 creatures is Shiny: it sparkles gold and gets +5% power',
    '277 rare colours and 29 alternate skins from the character pages can turn up; wear them from a creature’s card (🎨 Looks)',
    'Frostbreach: the Frost Titan raid (3 tries a day), a daily 2-hour blizzard, surprise doors and new shard rewards',
    'New shard rewards: Shiny lure, Frozen eggs, paint a look, and a Frozen Uquna'] },
  { v: 121, date: '2026-12-08', title: '🕳️ New Hole sprites and battle poses', items: [
    'Hole and his Devil Form use their new sprites',
    'In Wilds battles, about 60 characters (and Uquna) now strike an attack pose and fall over in their own knocked-out pose'] },
  { v: 120, date: '2026-12-08', title: '✨ Wilds: second forms', items: [
    'Hole, Lycion, Velara and Back Shatter can awaken their second form (Devil, Rage, Sinner and Active Form) at a high level and ★★ bond',
    'Second forms get a new look, stronger stats and a signature move',
    'Battle sounds (turn off in Shop), and Agent Vex and the Directors now talk',
    'Wild battles are a little harder; rival and Directorate rewards are a little lower'] },
  { v: 119, date: '2026-12-08', title: 'Notoner’s name', items: ['Noteller in Wilds is now called by its real name: Notoner'] },
  { v: 118, date: '2026-12-08', title: '🍄 Two new Wilds creatures', items: [
    'Mother Mushroom (Legendary, Hybrid tank) now leads Something Isn’t Right and is its new Warden',
    'Notoner (Rare, Anomaly tank) floats around The Casino with its Balloons'] },
  { v: 117, date: '2026-12-08', title: '🌿 Wilds: real battles', items: [
    'Battles now use your whole squad: pick moves from each creature’s file, switch, use berries and cells',
    'Status effects, temperaments and held items (Shop), plus day, night and real weather change what lives in the grass',
    'New 🎒 Trainer tab: daily rival Agent Vex, The Directorate (5 battles in a row), eggs that hatch with your steps',
    'Send a creature to a friend with a trade code'] },
  { v: 116, date: '2026-12-08', app: 11, title: '🥤 Scan your Monster', items: [
    'Monster → 📷 Scan a can: the barcode logs the right flavour and its caffeine',
    'Home-screen button “+1 Monster” (hold your home screen → Widgets → Uquna)',
    'Hold the Uquna icon → “Scan a Monster”',
    'A reminder when you forgot your usual Monster (turn off in Settings → Reminders)'] },
  { v: 115, date: '2026-12-08', title: 'Update notes', items: [
    'You now get a notification when Uquna updates, with what changed',
    'All updates are listed in Settings → What’s new'] },
  { v: 114, date: '2026-12-08', title: '🟠 “Almost full” for the bus', items: [
    'The “How full is the bus?” question has 4 answers: seats, standing, almost full, packed',
    'The bus guess can now say “almost full” too'] },
  { v: 113, date: '2026-12-08', app: 10, title: '🚌 Bus detection with Uquna closed', items: [
    'The Android app looks for your bus around your school trips, even when Uquna is closed',
    'The notification shows where to get off and if the bus is late',
    'Needs location “Allow all the time”: Settings → Bus & travel'] },
  { v: 112, date: '2026-12-07', title: '🚌 Knows when you’re on the bus', items: [
    'Your location is matched with the live buses: Today shows where to get off and the delay',
    'Picks Middelharnis or Oude-Tonge by where you are in the evening and moves your school alarm'] },
  { v: 111, date: '2026-12-07', title: '🚌 How busy will the bus be', items: [
    'A guess from school rush, holidays and rain, which learns from your answers',
    'Suggests a quieter bus that still gets you to school on time'] },
  { v: 110, date: '2026-12-07', title: '20 new things', items: [
    'Stuck lifts, recovery map, warm-up, protein spread',
    'Bedtime coach and caffeine cutoff',
    'Study timer, test week, grade you need',
    'Payday, what it costs, busy week',
    'Plan tomorrow, leave now, best of the week, voice quick add',
    'XP levels, challenges, Overwatch vs sleep, backup check'] },
];
