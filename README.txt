WPR MENU BOARD (Wentzville Pizza Ranch)
==========================
The TV's built-in browser opens ONE web address. The page reads schedule.json and shows the right
price slides, with a Pizza Ranch ad between every price slide (price, ad, price, ad...).
Hosted on GitHub Pages; the TV just opens the site address. Images/videos come from the old Displai My Library.

WHAT PLAYS WHEN (same order and times as the Wentzville Displai playlist; the first match wins)
  1. Holiday dates (list in schedule.json), 10:00-22:00  -> holiday prices
  2. Closing: Sun-Thu 8:25-9:00 PM and Fri 8:55-9:30 PM show the full menu for 30 s, then one 10 s ad, and repeat.
     Saturday 8:55-9:30 PM is the menu only (no ads).
  3. Dinner Mon-Wed 4:00-8:25 PM
  4. Lunch Mon-Fri 9:00 AM-4:00 PM
  5. Weekend Sat-Sun 9:00 AM-8:55 PM
  6. Weekend prices on Thu & Fri nights 4:00-8:55 PM
  7. Non-open times, daily 9:00-10:30 PM -> menu image plus ads
  Outside all of those: blank black screen ("outsideWindows": "blank"; or put a deck name there).
Times use the TV's own clock and time zone.

WHAT IS IN THE ROTATION NOW
  Price slides (10 s each): lunch, dinner, weekend, holiday = slides/<deck>-2024-12-23.jpg
  Menu (30 s): slides/menu-2025-02-13.jpg  (the menu and non-open decks)
  Ads: ONE shared list ("ads" in schedule.json) used by Lunch, Dinner, Weekend, Holiday and Non-Open
  (the Menu deck has no ads). One ad plays after every price slide, in list order, 10 s each
  (pictures), videos play to their end. The list order mixes FZ, food, deals and videos.
  An ad is skipped automatically when it is switched off or outside its dates (see below).

AD ON/OFF AND DATE WINDOWS (all optional, per ad line in the "ads" list)
  "enabled": false          parks the ad (stays in the list, never plays). Remove it or set true to turn on.
  "start": "11-27", "end": "12-25"
                            plays only from that month-day through that month-day, every year, by the
                            TV's own date. A window may wrap over New Year (e.g. "12-15" to "01-05").
                            Start and End may also be Easter, Easter+N, Easter-N (N is days), or AshWed
                            (Easter-46). The player figures those for the year of the day on screen.
                            Give both start and end, or neither.
  "seconds": 5              overrides the length for that ad (the Wristband ad uses 5).
  "stores": ["wpr"]         written by the ad sync from the Drive folder the file is in.
                            Leave it off and both stores play the ad. ["wpr"] is Wentzville only.
                            ["cpr"] is Cottleville only. The folder decides; the ad name does not.
  Example: { "file": "ads/christmas.jpg", "start": "11-27", "end": "12-25" }

SEASONAL / MANAGED ADS (currently in the list)
  Christmas                      11-27 to 12-25 (dated)
  Gift Cards Tis the Season      11-27 to 12-24 (dated)
  Father's Day 2                 06-01 to 06-21 (approximate window - Father's Day moves each year; adjust)
  July 4th                       06-25 to 07-04 (dated)
  Easter                         OFF ("enabled": false) - Easter moves every year; turn on by hand, then off
  Baseball (Always a Hit, Grand Slam Savings)  OFF - Cardinals season over; turn on in baseball season
  Football (Fan Favorite, Game Day)            ON  - check monthly
  Basketball For the Win         ON  - check monthly
  Volleyball Dig our Buffet      ON  - check monthly
  Parked (OFF, old/dated): Buffet Day Raydiant (unclear what it is for - Joel to confirm)
  Everything else in the list is on all year, including Locally Owned Wentzville, the Community
  Impact promo and video, the Buffet video, Wing Nite 1 and 2, FZ ads, Now Hiring and the gift card ad.

HOW TO UPDATE (plain language)
  Everything is edited in the GitHub repo (add/replace files, edit schedule.json, commit). GitHub
  Pages republishes in about a minute and the TV picks it up within about 5 minutes.
  Change a price slide: upload a new 1920x1080 .jpg/.png to slides/ (same file name replaces it, or
                        use a new name and change that deck's "file" in schedule.json; "seconds": 10).
  Ads are managed in the TV Ad Manager sheet and the Drive folders (see HOW TO MANAGE ADS).
                        Do not edit the "ads" list by hand; the Sunday sync rewrites it.
  Ad length:            default "adSeconds": 10 for pictures. A video with no "seconds" plays to its end
                        (if it errors or stalls, the player skips it after about 3 minutes).
                        The sheet's Seconds column sets the length.
  Ads by deck:          every deck with "ads": true uses the shared list; "ads": false shows no ads (menu deck).
                        (A deck may also have its own "extraAds" list; none do now.)
  Add a holiday:        add a line to "holidays":
                        { "date": "2027-07-04", "name": "4th of July", "from": "10:00", "to": "22:00", "deck": "holiday" }
                        Holidays override every other rule.
  Change times/days:    edit the matching line in "rules" (24-hour times; days 1=Mon ... 7=Sun).
  Pattern:              "adEvery": 1 means price, ad, price, ad...
  Keep the commas and quotes exactly; one missing comma stops the file from loading and the board
  keeps using the last good copy until it is fixed.

TESTING THE SCHEDULE (no TV needed)
  Local:  python3 -m http.server 8080  in this folder, then http://localhost:8080/
  Fake the time: ?test=YYYY-MM-DDTHH:MM   e.g. ?test=2027-01-01T12:00    (add &speed=30 to run 30x faster)
  On the real site: https://jumpman64ds.github.io/wpr-menuboard/?test=2027-01-01T12:00&speed=30
  Cottleville: https://jumpman64ds.github.io/wpr-menuboard/cpr/?test=2027-01-01T12:00&speed=30
  Add &debug=1 (test mode shows it automatically) for the green box with the simulated time and deck.
  Every ad, including ones that are off or out of season: https://jumpman64ds.github.io/wpr-menuboard/test.html
  That page uses the same 1920x1080 stage as the store players. Stills stay up 5 seconds (?sec=N);
  videos play through. Press L to hide the corner label (?label=0 starts with it hidden). The label
  shows the date window resolved for this year and next. Not linked from the store players.

TV COMPATIBILITY
  Plain old-style JavaScript, no libraries; the picture scales to fill any screen size. Stills are
  cropped to 16:9 and fill the frame. Videos play in the frame.
  The offline cache (sw.js) is optional. The page remembers the last good schedule.json and reloads at ~4 AM.
  It must be served from a web address (http/https), not opened as a file.

FILE NAMES: library files were renamed to lowercase-with-hyphens (e.g. "Wing Nite 1.jpg" -> ads/wing-nite-1.jpg).
Pictures are JPEG (about q88 or the original). Stills are cropped to 16:9 and fill the screen.

COTTLEVILLE MARKETING TV (CPR)
  Ads only, no price slides. The TV opens https://jumpman64ds.github.io/wpr-menuboard/cpr/
  Same hours as Wentzville, and the same player (player.js). Its schedule is cpr/schedule.json.
  Main hours, every day 9:00 AM until that day's closing window: shared ads plus Cottleville-only ads,
  10 s each (the Cottleville wristband is 5 s; videos play to the end). The dine-in menu replaces every
  6th ad for 10 s. Closing windows match Wentzville (menu 30 s, then one ad; Saturday close is menu only).
  After closing until 10:30 PM is the non-open deck (menu plus ads). Blank outside those windows.
  Holidays and ad date windows work the same way. On a holiday the Cottleville screen stays on ads.
  The Sunday ad sync rewrites the ads list in schedule.json from the Wentzville tab, and
  cpr/schedule.json from the Cottleville Marketing tab. Hours, price slides, and closing windows
  stay as they are in those files.

HOW TO MANAGE ADS
  Staff change ads in Google Drive and the TV Ad Manager sheet, not in the repo.
  Sheet: TV Ad Manager
  https://docs.google.com/spreadsheets/d/1KxI0vXzZNd9DsTnbP5AiXnbbcJjRIxTpRw7Poz6cj_8
  Tabs: Wentzville, and Cottleville Marketing.
  Put the file in one Drive folder. The folder decides which TV plays it:
    Both Stores        Wentzville and Cottleville
    Wentzville Only    Wentzville TV only
    Cottleville Only   Cottleville TV only
  A general FunZone ad can go in Both Stores. An ad for one specific FunZone game stays in that
  store's folder. Do not lock an ad to a store because its name says FunZone; move the file.
  On the sheet row: On (checkbox), Start and End as MM-DD, Easter, Easter+N, Easter-N, AshWed, or blank.
  Seconds: blank pictures use 10; a blank video plays to the end, or is skipped after about 3 minutes
  if it errors or stalls.
  The Sunday sync (also runnable by hand) downloads the files and
  republishes. GitHub Pages updates in about a minute, and the TV picks it up within about 5 minutes.
  A new file dropped in a folder with no sheet row is still played (on, 10 seconds). To have the
  sync add that row itself, create a Google service account, share the sheet with it as Editor,
  and save its JSON key as the repository secret GOOGLE_SA_JSON. Until that secret exists, add the
  row by hand; the ad still plays.

FAMILY ROOM TV (CPR lobby)
  Loops all day. Open hours and closing windows do not apply.
  https://jumpman64ds.github.io/wpr-menuboard/cpr/family-room/
  Each pass: Mission & Vision (20 s), 10–15 candid photos, one ad, 2–3 Team Member Spotlights
  (20 s each), one ad, the Party Room (30 s), another 10–15 candids, one ad, 2–3 Spotlights,
  one ad, Logo History (20 s), and FZ Rewards Explain (30 s). Then it repeats. Candid layouts
  still change every 5–8 s (2x2, mosaic, zoom, or a sliding row). Landscape photos in that row
  use wide tiles; tall frames are only for portraits. Ads are a shuffled set of the marketing
  images. Book Your Holiday Party keeps its 11-01 to 12-20 window, and the Community Impact
  video plays to the end. To mix in another photo folder later, sync it into manifest.json
  under a new key and add that key to candidPools in cpr/family-room/index.html.
  Candids and spotlight photos stay in the public Drive folders. The "Family Room photos"
  GitHub Action lists those folders every Sunday at about 6 AM Central (and when someone
  runs it by hand), saves JPEGs under cpr/family-room/photos/, and updates manifest.json.
  The page reads that file when it loads and again once a day, so a new photo shows up
  without reloading the TV. Add or remove pictures in Drive; do not commit the photos by hand.
