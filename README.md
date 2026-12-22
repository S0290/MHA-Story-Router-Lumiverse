# MHA - Helper Bot Extension for Lumiverse (test version)

A port of the SillyTavern extension [MHA - Helper Bot Extension](https://github.com/S0290/MHA-Story-Router) to
[Lumiverse](https://github.com/prolix-oc/Lumiverse), for the "My Hero Academia RPG — The Living World" bot and its
three lorebooks (story, characters, world).

Before each reply it reads the era, scene, location, cast and state codes from the bot's HUD and routing comment,
then picks from the three books what fits the moment: the canon scenes, each present person's portrait and state
for the era, the place, the Quirks of the people in the scene, and a few situation notes. The rest of those books
stays out of the prompt. It also shows the bot a short menu of the era's scenes and of the states people can move
to, and sends your story's facts with every reply. During an event fought on several fronts at once (U.S.J.,
Kamino, Deika, the war at Gunga and Jaku, the final war, the films' climaxes) it also tells the bot what is
happening on the fronts you are not on, and moves those fronts on step by step. By themselves they go at most two
steps past the last scene the bot named (a setting), so a long talk cannot run a battle to its end. People who call or
write messages get their full entries like everyone in the scene. The years long before the story (All For One and
Yoichi, Nana, the Shimura and Todoroki houses, other early lives) are periods of their own; a memory of them during a
present scene brings the one scene it is about, and "Return from flashback" goes back to the present. Other lorebooks
are not touched.

The routing is the SillyTavern extension's own code (router 1.27.0), unchanged: `lib/` holds its five logic files
as they are. Only the connection to the app is new. How the routing works is explained in the
[SillyTavern extension's README](https://github.com/S0290/MHA-Story-Router#readme).

**This is a test version.** It has been checked against the SillyTavern extension on recorded chats (same entries,
same text, same scene menu on every turn tried), but not yet inside a running Lumiverse.

## What you need

- Lumiverse, with its owner account (only the owner can install extensions).
- The Living World card.
- The three lorebooks, **Lumiverse edition** (`MHA_CHARACTERS.json`, `MHA_WORLD.json`, `MHA_STORY.json` from the
  `books` folder of this release). They are the same books as the SillyTavern ones, with each entry's SillyTavern
  number and order kept in the entry: Lumiverse's import drops both, and the rules use them to break ties. The
  SillyTavern files work too, but some character and world picks then come out slightly differently; the status
  says so when a book lacks the numbers. The years long before the story, and memories of them, need all three books
  from 22 December 2026 or later; the other fronts of a battle need the story book from 17 December 2026 or later.

## Install

1. **The extension.** Either:
   - **From GitHub:** in Lumiverse's extension manager, install from this link:

     ```
     https://github.com/S0290/MHA-Story-Router-Lumiverse
     ```

   - **From the zip:** unzip it so that `spindle.json` ends up at
     `<Lumiverse folder>/data/extensions/mha_story_router/spindle.json`, then use **Import local** in the extension
     manager.
2. **Permissions.** Allow the four it asks for:
   - `generation` — to see the lorebook entries just before each reply and pick from them;
   - `interceptor` — to add the scene menu, the state menu, the other fronts of a battle and your facts to the
     prompt;
   - `chats` — to keep this chat's era, pins and facts in the chat;
   - `world_books` — read only: to read the MHA books ahead of your first reply and show their names.
     Without it everything still works, but the first reply after Lumiverse starts may come without routing
     (see below).
3. **The books.** Import the three Lumiverse-edition books as world books and attach them to the character (or to
   the chat, or globally).
4. Open the **MHA** tab in the side drawer. After your next message it shows what was picked.

## The MHA tab

Everything the SillyTavern panel and slash commands did is in the tab:

| SillyTavern | Lumiverse tab |
| --- | --- |
| Settings panel | **Settings** (same settings, same defaults; kept per user) |
| `/mha-era MHA-09`, `/mha-era auto` | **Era** box (empty = automatic) |
| `/mha-pin`, `/mha-unpin` | **Find a scene to pin**, then **Pin** / **Unpin** |
| Facts box, `/mha-fact` | **Facts of this story**, one per line |
| What-if checkboxes | **What-if branches** |
| `/mha-dossier Mirko` | **Send a dossier with the next reply** (asking in your message, "Show me the full dossier on Mirko", works as before) |
| `/mha-story`, status | **Last scan**, and **Check now** to look at the chat without sending anything (during a battle it also shows the event, its step and the fronts sent) |

Era, pins, facts and what-if branches belong to the chat and are kept in its data, as in SillyTavern.

## Differences from SillyTavern

- **One entry per book.** Each book's picks go into the prompt joined into one of the book's entries (its
  always-on entry when it was picked), in the order SillyTavern puts them, with every other entry of the book left
  out. The text is the same; the three books come as three blocks instead of being mixed by order number. This
  also keeps Lumiverse's entry groups from dropping a pick.
- **First reply.** Reading the three books takes about ten seconds, which is also how long Lumiverse waits for a
  lorebook extension. The extension reads them ahead when Lumiverse starts, when you open a chat and when you open
  the tab, so the first reply normally does not wait. If a reply comes before that has finished, that one reply
  goes out with the books' own keys, and the next is routed.
- **No "Past budget" setting.** Lumiverse never drops the entries the extension sends to fit a budget.
- **Hidden messages** count when the extension reads the last few messages (Lumiverse gives extensions every
  message without saying which are hidden). In SillyTavern they are skipped there. They count in both apps when it
  looks at how far the story has come.
- Every reply, Lumiverse hands the extension all ~11,000 entries of the three books; expect a fraction of a second
  for that on each reply.

## Reporting problems

Say what happened, which era, and copy the **Last scan** text from the tab. Lumiverse's version and whether the
books are the Lumiverse edition help too.

## Building

`dist/` is built from `lib/` and `src/` with Node (no other tools):

```
node tools/bundle.mjs
```

`tools/lumiverse-books.mjs` makes the Lumiverse edition of a book from the SillyTavern file:

```
node tools/lumiverse-books.mjs MHA_STORY.json books/MHA_STORY.json
```

`tests/` compares the port with the SillyTavern extension on recorded chats and, with `WRITTEN=1`, on written scenes (`parity.mjs`) and checks the tab and
its requests (`flows.mjs`); both need a SillyTavern folder with the books, the extension and MHA chats
(`ST_USER_DIR`).

## License

MIT, as the SillyTavern extension.
