// ICE v7.0 – onglet « Guide » de l'accueil et bouton d'aide « ? » (présent sur tous les écrans)
import { modal, esc } from './ui.js';

const ETAPES = [
  ['📸', 'Add your photos', 'Create a batch, then drop your photo folder or click “My phone”. HEIC photos from the iPhone work. About 4 photos per item: front, back, labels, details.'],
  ['❓', 'Answer one question', 'Who is it for? The rest is optional.'],
  ['🧠', 'ICE sorts and writes', 'It groups the photos by item, reads the labels and writes the title, description, price, size, condition, colours, measurements and parcel size, with your templates.'],
  ['✂️', 'Check', 'ICE only asks you about what it isn\'t sure of (size, brand, model…). Keys 1, 2, 3 or Enter: a few seconds per listing.'],
  ['🚀', 'Publish', 'Online or as a draft, and the pace. ICE publishes one listing at a time, with human delays. You can close the ICE tab, but leave Chrome open.'],
  ['♻️', 'Then ICE takes care of the rest', 'Messages to people who favourite, relisting of stale listings, backup of your wardrobe, automatic stock. In your Vinted wardrobe, the ICE bar on the left does the rest in bulk, and the ICE bubble at the bottom left shows whether everything is running.'],
];
const RACCOURCIS = [['1 à 9', 'choose an answer'], ['↑ ↓ then Enter', 'choose with the keyboard'], ['Space', 'all good, next listing'], ['← →', 'previous or next photo'], ['E', 'edit the rest of the listing'], ['Esc', 'fermer']];
export const FAQ = [
  ['My photos are on my phone', 'In a new batch, click “My phone” and point your phone\'s camera at the QR code. Just once: add the page to your home screen (iPhone: ••• › Share › “Add to Home Screen”). After that, open ICE on your phone and choose your photos: they arrive in your batch, and ICE sorts them and writes the listings. Computer off? They wait for up to 7 days.'],
  ['Publish from my phone', 'On the phone\'s ICE page, “À publier” shows the listings that are ready. Tap a listing to read it and change its price, then “Publier”: your computer puts them online with the usual delays (Settings › Publishing). It must be on, with Chrome open; otherwise they go out as soon as Chrome opens. A listing is never published twice.'],
  ['Dropbox or Google Drive', 'Install the Dropbox or Google Drive app for computers: the folder appears in the Finder (or File Explorer), and you drag it into ICE like any other folder.'],
  ['Artificial intelligence', 'It is included in ICE: nothing to paste, nothing to pay. A daily limit prevents abuse, it resets on its own at midnight (Settings › Artificial intelligence › “Check” shows where you are). Do you have your own Gemini key? Same place, “Use my own key”.'],
  ['Does ICE remember my corrections?', 'If you change a price (26.90 instead of 27) or add a sentence to a description, ICE offers to do it everywhere. It\'s all in Settings › “Your habits”, and can be removed in one click.'],
  ['Photo retouching', '“Improve” changes the background and light, “Worn” shows it worn by a real person, at home, face out of frame. ICE\'s AI does it, in a few seconds and without opening a tab (a few photos per day and per month; what is left today is shown next to the buttons). Once the limit is reached, ICE offers the free Gemini site (your Google account, opened in the background). Colour, shape and flaws never change, and the original is kept (↩️).'],
  ['Several Vinted accounts', 'The safest: one Chrome profile per account, with ICE in each. ICE sees which account is logged in and sorts its messages by account.'],
  ['Updates', 'When a version comes out, a small “Switch to …” button appears at the top left of ICE, next to the version number. One click: ICE installs it, restarts, reopens on its own and tells you if it worked. The 1st time, Chrome asks for the “ice-vinted” folder: choose it and accept. Your batches, photos and listings are kept. Never delete the extension: that erases your listings.'],
  ['My recap', 'Your account, top right › Recap: the time ICE saved you, your sales, what ICE did for you day by day and your batches on their way to ×2. The time is an estimate (about 6 min per listing written, 4 per listing put online, 5 per AI photo or relisting, 1 per message). A sale only counts as “after an ICE message” if it\'s the same buyer and the same item.'],
  ['Does ICE work with the computer off?', 'No: an extension only runs while Chrome is open. Tick “Keep the computer awake when it is plugged in” (Settings, or the ICE bubble): with a Mac or PC plugged in, lid open and Chrome open, ICE works all night. What was planned goes out as soon as Chrome reopens, nothing is lost.'],
  ['The ICE bubble on Vinted', 'The ICE circle at the bottom left: green, everything is running; orange, something is paused (sending off, outside hours, computer on battery); red, something is missing (Vinted login, Gemini key). Click it to set everything without opening ICE. “⇄” moves it to the right.'],
  ['The real Vinted offer for favourites', 'On top of the message, ICE sends a real Vinted offer: the buyer accepts it in one click. With “Offer by type of item”, it follows your scale: for example 5 € less, jeans never below 20 €, corduroy trousers never below 10 €, and a bit less when the item has been there for long. Never below half the price, and never if an offer is already in the conversation. Settings › Message to favourites.'],
  ['A buyer adds several favourites', 'ICE waits a few minutes and sends them a single “bundle” message: the discount on the item, plus a price for everything (never below the sum of your minimums). The buyer makes the bundle from your profile.'],
  ['Print all my shipping labels', 'Menu › “To ship”: “Download all” puts all the shipping labels in a single PDF, “Download” takes the one for a single sale. You can choose the folder on your computer where they are saved. The PDF with all the labels starts with a page for preparing the parcels (photo, title, SKU, buyer). Print at 100%, without “fit to page”.'],
  ['I also use another tool that writes to people who favourite', 'Keep a single tool for the message to favourites, otherwise the buyer gets two: turn it off in the other tool or in ICE. ICE never writes a 2nd message: if the other tool has already said thanks for the favourite, ICE only adds the real offer. The ICE bar and bubble are on the left to leave room for other tools\' buttons.'],
  ['What ICE never does', 'Enter a password, sell below your minimums, make up a measurement, or talk about prices for you. Thank-you after the sale, review request and answers to simple questions (measurements, size, material, shipping) only if you turn them on: Messages › Thanks and questions.'],
  ['Does ICE answer my buyers?', 'Only if you turn it on, and only simple questions whose answer is written in the listing: measurements, size, material, condition, availability, shipping. A measurement that isn\'t in the listing, a question about price, a problem with an order or an unusual question: ICE sends nothing, the conversation stays unread and you get a “waiting for you” notification.'],
];

export function initAide() {
  if (document.querySelector('#aide7')) return;
  const b = document.createElement('button'); b.type = 'button'; b.id = 'aide7'; b.title = 'Help: step-by-step guide and frequent questions'; b.innerHTML = '<span>?</span> Help';
  b.onclick = ouvrirAide; document.body.appendChild(b);
}
function ouvrirAide() {
  const v = modal({ titre: 'How it works', classe: 'aide', corps: `<div class="guide">${etapesHtml()}</div><h3>“Check” shortcuts</h3>${raccourcisHtml()}<p class="muted">The full guide and frequent questions: My batches › Guide.</p>`, pied: '<button type="button" class="btn" data-g>Open the guide</button><button type="button" class="btn primary" data-x>OK</button>' });
  v.$('[data-x]').onclick = () => v.fermer();
  v.$('[data-g]').onclick = () => { v.fermer(); document.querySelector('nav button[data-tab="annonces"]')?.click(); setTimeout(() => document.querySelector('#htabs button[data-h="guide"]')?.click(), 50); };
}
const etapesHtml = () => ETAPES.map(([ic, t, d], k) => `<div class="g-et"><div class="g-n">${k + 1}</div><div class="g-ic">${ic}</div><div><b>${esc(t)}</b><p>${esc(d)}</p></div></div>`).join('');
const raccourcisHtml = () => `<div class="g-kbd">${RACCOURCIS.map(([k, d]) => `<span><kbd>${esc(k)}</kbd> ${esc(d)}</span>`).join('')}</div>`;

export function rendreGuide(c) {
  c.innerHTML = `<div class="guide"><h2>How it works</h2><p class="muted">From your photos to your listings online, step by step.</p>${etapesHtml()}
    <h3>“Check” shortcuts</h3>${raccourcisHtml()}
    <h3>Frequent questions</h3>${FAQ.map(([q, r]) => `<details class="g-faq"><summary>${esc(q)}</summary><p>${esc(r)}</p></details>`).join('')}</div>`;
}
