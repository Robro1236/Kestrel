# Publishing Kestrel to the App Store and Google Play

For whoever publishes the app (Rotary) and for us. Store rules were read on January 1, 2027. They change, so check the links at the bottom before submitting.

## Where it stands

Done in the code:

- Privacy policy, "not a government app" notice, sources and contact link, inside the app (menu > Privacy and sources) and at `/privacy` on the website.
- Only the permissions Kestrel uses. Android asks for approximate location only, so Google's precise-location declaration (required from January 27, 2027) should not apply.
- Coordinates are rounded to about 1 km before any lookup.
- Android backups are off, so the family card's medical details stay on the phone as the app promises.
- Permission questions say why, in English and Spanish. The encryption question is already answered.
- Expo SDK 58: builds with the iOS 27 SDK (Apple requires it from April 2027) and targets Android API 36 (Google's current minimum).
- iPad windows can turn and resize, which Apple expects from apps built with the iOS 27 SDK.
- App Store page in English and Spanish, ready to upload: `store.config.json`.
- Draft screenshots at Apple's sizes: `docs/store-screenshots/`.
- Test builds compiled on January 1, 2027 for Android and for the iPhone simulator.

Not done, and not possible from our computers: store accounts, signed builds, and testing on real iPhones, iPads and Android phones. The iPhone build has compiled but nobody has opened it.

## Decide first

| Decision | Why it matters |
|---|---|
| **Whose accounts?** Use Rotary's, registered as an organization. | The store shows the account's name as the seller. Google makes new *personal* accounts run a test with 12 people for 14 days first. Organization accounts need a D-U-N-S number, which can take weeks, so start here. |
| **App ID**, now `org.kestrel.app` in `app.json` (two places) | It can never change after the first upload. Use a web address Rotary owns, such as `org.yourclub.kestrel`. |
| **Store name** | Names must be unique on the App Store, 30 characters at most. Suggestion: `Kestrel: Emergency Plan`. |
| **Contact** | The app links to our public GitHub issues page. An email address is better for the public. Change `SUPPORT_URL` and the text beside it in `app/privacy.tsx`, and the Spanish in `src/es.ts`. |
| **Who owns the server?** | Supabase and Vercel are on our free student accounts. Move them, or agree who watches them. |

Costs: Apple is $99 a year (nonprofits can ask for a waiver). Google is $25 once.

## Build and submit

1. **Put the new version of the website live.** Both stores open the privacy link: https://kestrel-tan.vercel.app/privacy

   Update the server function too. On January 1, 2027 the live one still took about 11 seconds for a county; the faster version is in this repo:

   ```powershell
   npx supabase functions deploy lookup
   ```

2. **Get access to the Expo project.** It is `@milklatte/kestrel`. Either its owner invites you, or you delete `extra.eas` and `owner` from `app.json` and make your own:

   ```powershell
   npx eas-cli init
   ```

   Then check `app.json`: that command adds a `permissions` list with precise location and the microphone. Delete the list.

3. **Supabase values.** Already set on `@milklatte/kestrel`. On a new project, add both, or the app shows no hazards or nearby help (`.env` is not uploaded). Copy the values from `.env`.

   ```powershell
   npx eas-cli env:set --name EXPO_PUBLIC_SUPABASE_URL --value "<from .env>" --environment preview --environment production --visibility plaintext
   ```

   ```powershell
   npx eas-cli env:set --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "<from .env>" --environment preview --environment production --visibility plaintext
   ```

4. **Make an Android test build.** No store account needed. It gives you a link that installs the app.

   ```powershell
   npx eas-cli build --platform android --profile preview
   ```

   For iPhone, real phones need the Apple account, so go through TestFlight (steps 6 and 7). Without one you can only check that the app compiles, or open it in the simulator on a Mac:

   ```powershell
   npx eas-cli build --platform ios --profile simulator
   ```

5. **Test it on real phones** with the list below.

6. **Build for the stores:**

   ```powershell
   npx eas-cli build --platform all --profile production
   ```

7. **Send the builds** to TestFlight and to Google's internal test track. Google wants the very first upload done by hand in Play Console.

   ```powershell
   npx eas-cli submit --platform ios
   ```

   ```powershell
   npx eas-cli submit --platform android
   ```

   The first iPhone build and submit ask you to sign in to Apple. Expo then makes the certificates and the App Store Connect entry.

8. **Fill in the App Store page.** Apple needs a contact for its reviewer. In `store.config.json`, add this inside `apple` (for the note, use the one below). This repo is public, so don't commit your phone number:

   ```json
   "review": { "firstName": "", "lastName": "", "email": "", "phone": "+1 ...", "demoRequired": false, "notes": "" }
   ```

   Once the build shows up in App Store Connect, upload the page:

   ```powershell
   npx eas-cli metadata:push
   ```

   Then add the screenshots, the copyright line (for example `2027 Your Club`), the price (free) and the privacy answers below by hand.

9. **Fill in the Google Play page** with the text and answers below.

10. **Submit both for review.** The App Store version waits for you to press Release after Apple approves it.

The Android signing key lives on the Expo account that made the first build. If the app moves to another Expo account before its first upload, that account can make a new key. After that, the same key has to move with it.

## Test on real phones

The phone apps have never been run as store builds. Check at least one iPhone, one iPad and one Android phone.

- [ ] **Use my location** finds the right town, on Android with approximate location too. Say no once: the ZIP code box still works.
- [ ] Make a plan, close the app, turn on airplane mode, open it again. The plan is still there.
- [ ] Local hazards and Nearby help load. If not, step 3 was missed.
- [ ] Family plan card: add a photo, tap **Share**, then **Email the card**, with and without a mail app set up.
- [ ] Turn on the kit reminders. The permission question appears.
- [ ] A phone set to Spanish opens in Spanish and asks for location in Spanish.
- [ ] The menu's last items are reachable with the largest text size.
- [ ] iPad: turn it sideways, then make the window small. The header never covers the page, and the progress strip sits just under the clock.
- [ ] Android tablet or foldable, turned sideways: the header doesn't cover the page. Large Android screens can ignore our portrait setting.

## Store page text

Apple's text is in `store.config.json`, in English and Spanish. The text here is for Google. If you change one, change the other.

**Name:** Kestrel: Emergency Plan

**Short description (Google, 80 max):** A free disaster plan and supply kit sized to your home and your area's risks.

**Category:** Utilities, or Lifestyle. Kestrel is not a medical app.

**Description:**

> Be ready for a disaster before it happens. Tell Kestrel where you live and who lives with you, and get your household's own emergency plan in about a minute.
>
> • A supply kit with real amounts for your household, including babies, older adults, pets and medical needs
> • The disasters most likely in your county, and what to do about each one
> • Current weather warnings, air quality and water system records for your area (US)
> • The nearest hospitals, fire stations, police, pharmacies and shelters
> • Step-by-step help for when something is happening now
> • A family plan card with contacts, medical needs and meeting places
> • Your plan opens without a connection
> • English and Spanish
>
> Free. No account, no ads, no tracking. What you enter about your family stays on your device.
>
> NOT A GOVERNMENT APP. Kestrel is an independent project. It does not represent and is not endorsed by any government agency. Its information comes from public sources: Ready.gov (https://www.ready.gov), FEMA (https://www.fema.gov), the National Weather Service (https://www.weather.gov), the EPA (https://echo.epa.gov), the CDC (https://www.cdc.gov) and CMS (https://www.cms.gov), plus OpenStreetMap and Open-Meteo.
>
> Kestrel does not replace official alerts or 911, and it does not give medical advice. In an emergency, call 911 and follow your local officials.

Keep the "not a government app" paragraph and its links. Google requires both. Don't use agency logos or seals in the screenshots.

**Privacy policy and support link (both):** https://kestrel-tan.vercel.app/privacy

**Note to Apple's reviewer:**

> No login is needed. Tap "Make my plan", type 95376, pick Tracy, keep one adult and tap "Build my kit". Location is optional: it only finds the area, and a ZIP code or city works instead.
>
> Kestrel is not a government app. All government data is public. Every card names its source, and the full list is under menu > Privacy and sources.
>
> The yearly kit reminders are local notifications. The app does not use remote push.

**Screenshots:** `docs/store-screenshots/` has six for each Apple size, with made-up names. They were taken from the website version on January 1, 2027, so they have no clock or battery bar. Apple wants screenshots of the app itself: compare them with a real iPhone and iPad first, and retake any that differ.

- Apple requires `iphone` and `ipad-13`. The two `iphone-duo` sets are required from April 2027 for apps built with the iOS 27.1 SDK or later.
- Google: at least 2 phone screenshots, plus 3 on a foldable from April 2027, and a 1024 x 500 banner.

## Privacy questions

Our reading of what the app does. Whoever owns the store account signs these answers, so read them against `app/privacy.tsx`.

| Question | Answer |
|---|---|
| Apple: data collected | **Coarse Location**: for app functionality, not linked to the person, not used for tracking. **Other Usage Data**: the "households prepared" count, same answers. |
| Google: data collected | **Approximate location** and **App interactions** (the same count). Optional: no. Encrypted in transit: yes. |
| Google: data shared | **Approximate location**: the app asks the National Weather Service, the EPA's map and Open-Meteo directly. |
| Contacts, health, photos, names | **Not collected.** They never leave the phone unless the person shares the card. |
| Tracking or ads | No |
| Google: government app | No, not affiliated with a government |
| Google: target age | 18 and over |
| Apple: age rating | In `store.config.json`: no to everything except **medical or treatment information**, which is "infrequent" because the app gives first aid kit and water safety advice. Apple works out the age. |

## Dates to watch

| When | What |
|---|---|
| January 27, 2027 | Google: apps that use precise location must justify it. Keep `ACCESS_FINE_LOCATION` blocked in `app.json`. |
| April 2027 | Apple: uploads need the iOS 27 SDK (we have it), and iPhone Duo screenshots with the 27.1 SDK or later. Google: apps must fill large screens, and need foldable screenshots. |
| August 2027 | Google: new apps and updates must target Android 17 (API 37). Needs an Expo SDK update. |

## Known limits

- Severe weather notifications work on the website only. Adding them to the phone apps needs Apple and Google push accounts, and `enableRemoteNotifications` turned on in `app.json`.
- On phones, **Share** sends the family card as text, without photos. Printing with photos works on the website.
- The Spanish was mostly translated by AI. Have a fluent speaker read it before launch.
- Nearby help, air quality and place search use free public services meant for light, non-commercial use. Check their limits before a big launch.

## Rules we read

- Apple: [review guidelines](https://developer.apple.com/app-store/review/guidelines/), [privacy answers](https://developer.apple.com/app-store/app-privacy-details/), [screenshot sizes](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/), [resizable windows](https://developer.apple.com/documentation/technotes/tn3192-migrating-your-app-from-the-deprecated-uirequiresfullscreen-key)
- Google: [government information](https://support.google.com/googleplay/android-developer/answer/9514050), [location](https://support.google.com/googleplay/android-developer/answer/17033915), [testing for new accounts](https://support.google.com/googleplay/android-developer/answer/14151465), [large screens](https://developer.android.com/blog/posts/google-play-adaptive-quality-standards)
- Expo: [environment variables](https://docs.expo.dev/eas/environment-variables/), [submitting](https://docs.expo.dev/submit/eas-json/), [uploading the App Store page](https://docs.expo.dev/eas/metadata/)
