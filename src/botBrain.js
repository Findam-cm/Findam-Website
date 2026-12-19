// Findam Bot: picks the best answer by scoring each topic against the question.
// Kept separate from the UI so it can be tested with many real questions.
import { REFERRAL_PROGRAMME } from './referral.js'

const n = new Intl.NumberFormat('en-US')

// Each topic: words/phrases (strong ones score 3, normal 1) and the reply.
// Phrases are matched on word boundaries, in English and common French.
const TOPICS = [
  {
    id: 'greeting',
    strong: [/^(hi|hello|hey|hiya|good (morning|afternoon|evening)|bonjour|bonsoir|salut|yo)\b[!. ]*$/],
    words: [],
    reply: () => 'Hello! I can help you find a home, unlock a landlord’s contact, list a property or refer a landlord. What would you like to do?',
  },
  {
    id: 'thanks',
    strong: [/^(thanks?|thank you|merci|ok(ay)?|great|cool)\b[!. ]*$/],
    words: [],
    reply: () => 'You’re welcome! Ask me anything else about Findam.',
  },
  {
    id: 'road',
    strong: [/\broads?\b/, /\btarr?(ed)?\b/, /goudron/, /distance (from|to)/, /how far/, /(road|distance).*(pass|fee|cost|price|how much|pay|extra|separate|include)/, /(walk|walking) (time|distance)/],
    words: [/\bdistance\b/, /\bfar\b/],
    reply: (c) => `“Distance from the main road” is an optional extra that costs ${n.format(c.roadFee)} FCFA, separate from the access pass. When you open Findam we ask if you want it. If you say yes and pay with MTN Mobile Money (and Findam confirms it), every listing shows how far it is from the main road, with the walking time, for ${c.roadHours} hours from your payment. If you say no, no listing shows it. It is all or nothing, not chosen per home, and you can still add it later from any home or your Account page.`,
  },
  {
    id: 'expiry',
    strong: [/expir/, /locked again/, /lock(s|ed)? again/, /after (24|48)/, /pass (ended|ends|finished|over)/, /how long/, /(pass|access) last/],
    words: [],
    reply: (c) => `A pass lasts ${c.hours} hours from the moment your payment is approved, and lets you unlock up to ${c.homes} homes. The time left shows at the top of the page and in your account. When it ends, all the homes you unlocked lock again; buy a new pass to unlock homes again.`,
  },
  {
    id: 'unlocked_list',
    strong: [/(where|see|find|view).*(unlocked|selected|chosen|picked) (homes?|houses?)/, /(unlocked|selected|chosen) (homes?|houses?).*(go|where|see|find)/, /my unlocked/],
    words: [],
    reply: () => 'The homes you unlock are listed on your Account page, under your access pass, with a link back to each one. They also show an “Unlocked” badge in search results, and the pass box at the top of the page opens that list.',
  },
  {
    id: 'pass',
    strong: [/access pass/, /\bpass\b/, /\bunlock/, /subscri/, /abonnement/, /d[ée]bloqu/, /(24|48) ?h(ours?)?\b/, /\block(ed)?\b/, /how many (homes|houses)/, /\b(2|two|4|four) (homes|houses)/, /(open|unlock) (more|another|other) (homes?|houses?)/, /\bupgrad/, /(rooms?|studio|apartment) pass/, /(studio|apartment).*(price|cost|how much|pay)/, /(how much|cost|price|pay).*(contact|number|unlock|location|landlord)/, /(contact|number|location).*(cost|pay|price|how much)/, /cost to (see|get|unlock|call)/],
    words: [/\bfee\b/],
    reply: (c) => `An access pass lets you choose up to ${c.homes} homes you like best and see each landlord’s phone number and the exact location for ${c.hours} hours. It costs ${n.format(c.fees.room)} FCFA for rooms and self-contained units, ${n.format(c.fees.studio)} FCFA if your homes include a studio, and ${n.format(c.fees.apartment)} FCFA if they include an apartment or house. Pay with MTN Mobile Money using the *126# code shown after “Pay now”, send us the transaction ID, and once Findam confirms it, open each home and press “Unlock this home”. You can upgrade later by paying only the difference. After ${c.hours} hours, all of them lock again.`,
  },
  {
    id: 'payment_problem',
    strong: [/no prompt/, /didn.?t (get|receive)/, /not (get|receive)/, /money (was )?(taken|deducted|gone)/, /deducted/, /charged/, /refund/, /rembours/, /payment (failed|not working|declined)/, /didn.?t work/, /being checked/, /still (pending|waiting|checking)/, /not (been )?confirmed/, /(paid|payed) but/, /could not (find|confirm)/, /code (does not|doesn.?t|did not|didn.?t) (work|open)/],
    words: [/failed/, /declin/, /problem/, /error/],
    reply: () => 'After you pay with the *126# code, send us the transaction ID from your MoMo SMS. Findam checks every payment by hand, usually within a few minutes during the day, and your purchase starts by itself once it is confirmed; your Account page shows “being checked” until then. If we could not find the payment, check the transaction ID in the SMS and send it again. If the code did not open, dial *126#, choose Transfer money and send the amount to the number shown. Still stuck? Contact the Findam team with the time, the amount and the number you paid from.',
  },
  {
    id: 'payment_methods',
    strong: [/mobile money/, /\bmomo\b/, /\bmtn\b/, /\borange\b(?! colou?r)/, /how (do|can) i pay/, /payment method/, /paiement/, /\bpayer\b/, /\*?126\b/, /transaction id/, /dial (the )?code/, /pay now/],
    words: [/\bpay(ing|ment)?\b/, /\bcard\b/, /\bcash\b/],
    reply: () => 'Payments on Findam use MTN Mobile Money. Press “Pay now” and dial the *126# code shown (it sends the exact amount to Findam’s MoMo number), confirm with your PIN, then type the transaction ID from your MoMo SMS and press “I have paid”. Findam confirms it and your purchase starts. Never share your PIN with anyone. Cards and cash are not accepted on the site.',
  },
  {
    id: 'contact',
    strong: [/contact/, /phone number/, /landlord.?s? (number|phone)/, /call (the )?(landlord|owner|agent)/, /num[ée]ro/, /reach the (landlord|owner)/],
    words: [/\bagent\b/, /\bowner\b/, /whatsapp/],
    reply: (c) => `A landlord’s phone number appears on the listing once you unlock that home with an access pass (${c.homes} homes of your choice for ${c.hours} hours: from ${n.format(c.fees.room)} FCFA for rooms, ${n.format(c.fees.studio)} FCFA with studios, ${n.format(c.fees.apartment)} FCFA with apartments). Sign in, open the home, press “Unlock this home”, and the number appears with a “Call now” button. Your unlocked homes are listed on your Account page.`,
  },
  {
    id: 'visit',
    strong: [/\bvisit/, /viewing/, /inspect/, /see the (house|home|room|place)/, /arrange/],
    words: [],
    reply: () => 'To visit a home, unlock its contact with an access pass and call the landlord to agree a time. The exact location and directions from where you are appear on the listing too.',
  },
  {
    id: 'location',
    strong: [/exact location/, /where (is|are) (it|the house|the home|this)/, /directions?/, /how (do|can) i get there/, /\bgps\b/, /itin[ée]raire/, /adresse/, /\baddress\b/, /\bmaps?\b/, /google maps/, /satellite/, /\blocation\b/],
    words: [/\bwhere\b/],
    reply: () => 'Every listing shows its neighbourhood and city; where the home is stays locked until you pay. With an access pass you see each home you unlock on the map with its pin (Map or Satellite), “Directions from my location” draws the route with the distance and travel time, the “Google” view shows local landmarks, and “Navigate with Google Maps” gives turn-by-turn directions. On the search page, your unlocked homes appear together on one map, and Google Maps can show any neighbourhood by name.',
  },
  {
    id: 'referral',
    strong: [/refer/, /r[ée]f[ée]r/, /commission/, /\breward/, /recompense/, /r[ée]compense/, /programme/, /program\b/],
    words: [/\bearn\b/, /\bgain\b/, /make money/, /bonus/, /credit/],
    reply: () => `${REFERRAL_PROGRAMME.name}: refer a landlord on the “Refer a landlord” page. Findam contacts and verifies them and lists their homes. Whenever a tenant pays to reach one of that landlord’s homes, or a home is rented, we notify you on the Refer page and the bell, so you can ask the landlord for your reward. The landlord pays you directly; Findam does not pay referral rewards.${REFERRAL_PROGRAMME.reward ? ` ${REFERRAL_PROGRAMME.reward}` : ''}`,
  },
  {
    id: 'list_property',
    strong: [/list (my|a|your)? ?(house|home|property|room|apartment|flat|studio)/, /list a property/, /(post|advertise|add|upload|put) (my|a) (house|home|property|room|listing)/, /i (am|m) a landlord/, /i have (a|an|some) (house|room|apartment|property|studio)s? (to|for) (rent|let|sell)/, /mettre en location/],
    words: [/\blandlord\b/, /\blist\b/, /\bsell my\b/],
    reply: () => 'To list a property: sign in, open “List a property”, add the title, city, neighbourhood, the full price in FCFA, bedrooms, a description, your phone number and up to 6 photos, then submit. An admin reviews it before it goes public, and you can mark it as taken from your account once it is rented or sold.',
  },
  {
    id: 'photos',
    strong: [/photo/, /picture/, /\bimages?\b/, /\bpics?\b/],
    words: [],
    reply: () => 'You can upload up to 6 photos per home. They are shown whole, exactly as taken, upright or sideways, and very large photos are shrunk automatically so they load fast on mobile data. Visitors can tap a photo to see it full screen.',
  },
  {
    id: 'prices',
    strong: [/how much (is|are|does) (the )?(rent|a room|a house|a studio|an apartment|a flat)/, /\bprices?\b/, /\bbudget\b/, /\bcheap/, /afford/, /\bfcfa\b/, /per (month|year|night)/, /\bloyer\b/, /\bprix\b/, /expensive/],
    words: [/how much/, /\bcost\b/],
    reply: () => 'Prices are full amounts in FCFA: rent is shown per month or per year, guest houses per night, and homes for sale show the full price. In search, type your budget in full (for example 150000 for 150,000 FCFA) and choose per month or per year.',
  },
  {
    id: 'alerts',
    strong: [/notif/, /\balerts?\b/, /tell me when/, /let me know when/, /new (homes|listings)/],
    words: [],
    reply: () => 'Search for the kind of home you want, then press “Notify me of new matches”. New matching homes appear on the bell at the top of the page, and as a pop-up on your phone or computer if you allow notifications.',
  },
  {
    id: 'taken',
    strong: [/\btaken\b/, /still available/, /is it available/, /already (rented|sold)/, /unavailable/, /no longer available/],
    words: [/\bavailable\b/],
    reply: () => 'Homes that have been rented or sold are marked Taken and hidden from search, so the homes you see can still be rented or bought. If a home you saved becomes taken, its contact closes.',
  },
  {
    id: 'verification',
    strong: [/verif/, /\bsafe\b/, /\bscam/, /\btrust/, /genuine/, /\breal\b/, /\bfake\b/, /arnaque/],
    words: [/\bsample\b/],
    reply: () => 'Every listing stays off the public site until a Findam admin has checked and accepted it, and Findam can visit and confirm homes. Homes marked “Sample” are examples, not real homes. Never pay a deposit before you have seen the home.',
  },
  {
    id: 'guest_house',
    strong: [/guest ?house/, /short (stay|let)/, /\bper night\b/, /\bweekend\b/, /furnished/, /\bhotel\b/],
    words: [],
    reply: () => 'Guest houses are furnished short stays, priced per night. Choose “Guest house” in the search filters to see them.',
  },
  {
    id: 'cities',
    strong: [/\bcit(y|ies)\b/, /\btowns?\b/, /which (areas|places)/, /where do you (work|operate)/, /\bdouala\b/, /\blimbe\b/, /\bkumba\b/],
    words: [/\bbamenda\b/, /\bbuea\b/, /\byaound[ée]\b/],
    reply: (c, q) => (/douala|limbe|kumba/.test(q)
      ? 'Findam does not cover that town yet. Today we list homes in Bamenda, Buea and Yaounde; more cities are coming.'
      : 'Findam lists homes in Bamenda, Buea and Yaounde. Pick a city in the search, or open “Homes in Bamenda”, “Homes in Buea” or “Homes in Yaounde” at the bottom of any page.'),
  },
  {
    id: 'sale',
    strong: [/for sale/, /\bbuy (a|an)? ?(house|home|land|property)/, /purchase/, /\bacheter\b/, /\bland\b/],
    words: [/\bbuy\b/],
    reply: () => 'Homes for sale show their full sale price in FCFA. Choose “Sale” in the property type filter, or open “Homes for sale” at the bottom of any page.',
  },
  {
    id: 'account',
    strong: [/sign ?up/, /register/, /create (an )?account/, /sign ?in/, /log ?in/, /password/, /mot de passe/, /\baccount\b/, /inscri/],
    words: [],
    reply: (c, q) => (/password|mot de passe|forgot/.test(q)
      ? 'On the Account page choose “Sign in”, then “Forgot your password?”. Enter your email and we send you a link to choose a new password.'
      : 'Press “Sign up” at the top of the page. Enter your name, email and a password of at least 8 characters (you can press “Show” to check it), and your account is ready in under a minute.'),
  },
  {
    id: 'saved',
    strong: [/\bsaved?\b/, /favou?rite/, /\bheart\b/, /shortlist/],
    words: [],
    reply: () => 'Tap the heart on any home to save it. Your saved homes are on the “Saved” page at the top of the site.',
  },
  {
    id: 'search',
    strong: [/\bsearch/, /\bfilter/, /looking for/, /\bfind (a|an|me)\b/, /bedrooms?/, /\bchambre/, /\bmaison\b/, /\bstudio\b/, /apartment|appartement/, /\bhostel/, /self.?contain/],
    words: [/\broom\b/, /\bhouse\b/, /\bhome\b/, /\bflat\b/, /\brent\b/],
    reply: () => 'Open “Property listings” and filter by city, type, bedrooms and your budget (per month or per year). Results show first; press “See location on map” for the area, and “Notify me of new matches” to be told when a new home is published.',
  },
]

const FALLBACK = 'I can help with finding a home, prices, the access pass, the distance-from-road extra, payments with MTN Mobile Money, exact locations, listing a property, alerts and the referral programme. Could you ask in a few more words?'

export function answer(question, context = {}) {
  const fees = { room: 15000, studio: 20000, apartment: 25000, ...(context.fees || {}) }
  if (context.fee && !context.fees) fees.room = context.fee
  const c = { fee: fees.room, fees, hours: context.hours || 48, homes: context.homes || 2, roadFee: context.roadFee || 1000, roadHours: context.roadHours || 48 }
  const q = String(question || '').toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!q) return { id: 'empty', text: FALLBACK }
  let best = null
  TOPICS.forEach((topic, index) => {
    const score = topic.strong.filter((re) => re.test(q)).length * 3 + topic.words.filter((re) => re.test(q)).length
    if (score > 0 && (!best || score > best.score || (score === best.score && index < best.index))) best = { topic, score, index }
  })
  if (!best) return { id: 'fallback', text: FALLBACK }
  return { id: best.topic.id, text: best.topic.reply(c, q) }
}
