# Yeti Packs

Describe a friend in one sentence. The AI picks a pack of crypto cards for them and explains each one in plain words. The pack is frozen in ice behind a link, and your friend cracks it open and keeps the cards, with no wallet to set up first and no fee to pay.

Everything runs on **Sui's test network with play money**. There is no mainnet setting.

## The cards

| Card | What is inside | Risk |
| --- | --- | --- |
| Staked SUI | A real staking position on the test network, which keeps earning for whoever holds the card | Medium |
| Play Dollar | A stand-in for a digital dollar | Low |
| Play LOFI | A stand-in for a memecoin | High |

A card is an object on Sui that holds the position itself (`move/yeti_packs/sources/position_card.move`). Whoever holds the card holds what is inside, and only they can take it out.

## How a gift travels

1. **Build.** The AI returns card choices, relative sizes and wording. It has no field for an amount. The code turns sizes into amounts, always rounds down, and never passes the budget or a card's limit.
2. **Send.** The sender's browser makes a gift key and keeps it. The app's play wallet fills a gift bag for that key, using the same contract as Slush gift links. The key and the wording travel after the `#` in the link, which browsers never send to a server.
3. **Open.** The page reads the contents from the chain, not from the link, so nobody can dress up an empty pack. The friend's browser signs with the gift key and the play wallet pays the fee.
4. **Take back.** The sender's browser holds a receipt that only the server can make. With it, an unopened pack goes back to the play wallet.

A visitor who only wants to try a pack can open it without signing in. The cards are then taken apart and the test money goes back to whoever filled the pack, so the sample pack doesn't run dry.

### From your own wallet

Nobody needs a wallet to send a pack, because the app's play wallet pays. A sender who connects one (Slush, or any Sui wallet in the browser) can pay from it instead:

- The staked SUI and the network fee come out of the sender's wallet, which signs the transaction itself. The app only adds the play dollars and pLOFI that the wallet is short of, since nobody else has them.
- The wallet can be set to any network. The app finishes each transaction on the test network and sends it there itself, so the wallet only has to sign.
- On a phone without a wallet in the browser, the menu offers to open the site inside the Slush app, or to use Slush's website.
- The pack belongs to that wallet on the chain. Only that wallet can take it back, and the app has no way to.
- Friends open it the same way and still pay no fee.

To try this without installing anything, open the site at `/?practice`. That adds a made-up wallet that signs by itself, lives in one browser tab and only knows the test network. Send its address some test SUI first. `/?practice=mainnet` gives one that is set to mainnet, as most wallets are.

There are no paid random packs. The sender sees every card before sending.

## What stops things going wrong

- The AI chooses only from the approved list, and every plan is checked again in code before anything is sent.
- Risk notes are written by us and always shown. Wording that promises gains is dropped.
- If the AI is off or fails, the sender gets a ready-made pack, and the app says so.
- The play wallet keeps a reserve so that packs already sent can still be opened.

## Run it

```bash
npm install
cp .env.example .env.local   # fill in what you have
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Checks the spending rules, links, server and pages |
| `npm run gift-trip` | Sends, opens and takes back real gifts on the test network, from the play wallet and from a visitor's own |
| `npm run publish-cards -- build.json` | Publishes the card package and mints the play coins |
| `npm run top-up` | Sends the play wallet more free test SUI |

The **Card practice** workflow publishes a practice copy and sends real cards with it. It makes its own wallets, so it needs no keys.

## Set up the play wallet

1. Make a new Sui wallet with its own new recovery phrase and use it for nothing else. An extra account under a phrase you already use would hand the site your real wallet.
2. Save its private key or its recovery phrase as `TREASURY_KEY` in the site's settings. No other place needs it.
3. Run the **Play wallet** workflow with the wallet's address and **publish** ticked. A throwaway wallet publishes the cards and hands everything over, along with some test SUI.
4. Save the package ID it prints as `CARD_PACKAGE` in the site's settings, then deploy again.

Every six hours the same workflow fills the live site's wallet back up to 20 test SUI. Its address is in `.github/workflows/play-wallet.yml`, so change it there for your own site. You can also run it by hand without **publish** to add 5 more.

## Turn on the AI

The AI runs through [Orbio](https://www.orbio.so), which offers many models on one key.

1. Copy your key from the Orbio dashboard and save it as `ORBIO_API_KEY` in the site's settings.
2. Pick a model from Orbio's list that supports structured outputs, and save its name as `ORBIO_MODEL`, such as `anthropic/claude-haiku-5.5`.
3. Deploy again. The deploy log then says whether the AI answered. That check builds one small pack, so each deploy uses a little Orbio credit.

An Orbio key has no spending cap of its own and draws on the whole account, so keep only what you're ready to spend there.

## Turn on Google sign-in

Both values below are public, and the site works without them (friends then need a wallet).

1. In the Google Cloud console, open **APIs and Services**, then **Credentials**, and create an OAuth client ID for a web application.
2. Under **Authorized JavaScript origins** add the site's address, such as `https://your-site.vercel.app`. Under **Authorized redirect URIs** add the same address followed by `/signed-in`.
3. In the Enoki portal, add Google as a sign-in provider with that client ID, and create a **public** API key with zkLogin turned on for testnet. No private key is needed, because the play wallet pays the fees.
4. Save the two values as `GOOGLE_CLIENT_ID` and `ENOKI_PUBLIC_KEY` in the site's settings, then deploy again.

## Known limits

- The visit limits are counted on each server instance, so they slow people down rather than stop a determined visitor. The hard stops are the play wallet's reserve and the balance on the Orbio account. Each instance also stops asking the AI after 150 packs a day and offers ready-made ones. The reserve also counts packs being filled at the same moment, but only on the same instance.
- Anyone who has the link can open the pack, so send it to one person.
- A sender can only take a pack back from the browser that made it. Packs from the sender's own wallet need that wallet too.
