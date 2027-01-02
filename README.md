# MHA - Helper Bot Extension for Lumiverse (test version)

A port of the SillyTavern extension [MHA - Helper Bot Extension](https://github.com/S0290/MHA-Story-Router) to
[Lumiverse](https://github.com/prolix-oc/Lumiverse), for the "My Hero Academia RPG — The Living World" bot and its
three lorebooks (story, characters, world).

Before each reply it reads the era, scene, location, cast and state codes from the bot's HUD and routing comment, then
picks from the three books what fits the moment: the canon scenes, each present person's portrait and state for the
era, the place, the Quirks of the people in the scene, and a few situation notes. The rest of those books stays out of
the prompt. It also shows the bot a short menu of the era's scenes and of the states people can move to, and sends
your story's facts with every reply. During an event fought on several fronts at once (U.S.J., Kamino, Deika, the war
at Gunga and Jaku, the final war, the films' climaxes) it also tells the bot what is happening on the fronts you are
not on, and moves those fronts on step by step. By themselves they go at most two steps past the last scene the bot
named (a setting), so a long talk cannot run a battle to its end; when time passes in the story, they go on by that
much. Everyday life has pages too (homes, work, shops, clinics, getting around), and they come up by what is going on
in the scene. People who call or write messages get their full entries like everyone in the scene. The years long
before the story (All For One and Yoichi, Nana, the Shimura and Todoroki houses, other early lives) are periods of
their own; a memory of them during a present scene brings the one scene it is about, and "Return from flashback" goes
back to the present. What your story changes about people (a lasting injury, a power that comes early, a death that
did not happen) is noted by the bot once and goes back to it with every reply. If you play a canon character your own
way, your version takes the place of canon's. Where your story has left canon for good (Magne lives, Mr. Compress
keeps his arm), 30 what-ifs give those people pages that fit it, and a gender swap makes anybody from canon a girl or
a boy, with another name if you like. The OVAs, the Team-Up Missions and the School Briefs novels can be played as
side stories. Other lorebooks are not touched, and a chat that has nothing to do with MHA gets nothing from these
books, even when they are attached globally.

The routing is the SillyTavern extension's own code (router 1.50.0), unchanged: `lib/` holds its logic files
and tables as they are. Only the connection to the app is new. How the routing works is explained in the
[SillyTavern extension's README](https://github.com/S0290/MHA-Story-Router#readme).

Since 0.7.0 the SillyTavern extension's **Hero notebook** is part of the port, see [below](#the-hero-notebook).

**This is a test version.** It has been checked against the SillyTavern extension on recorded chats and written scenes
(same entries, same text, same scene menu on every turn tried, apart from turns right after messages were hidden, see
[below](#differences-from-sillytavern)), but not yet inside a running Lumiverse. The notebook has been tried in a stand-in for Lumiverse's page and its
extension interface, button by button, and against what its public source code says about permissions, files and limits.

## What is new in 0.9.0

- **Stories for the group you belong to.** A student of Class 1-B who was alone in the dormitory was offered nothing but Class 1-A's
  scenes, because the menu only looked at who was there. It now reads the affiliation in the status panel, and the side stories of that
  group stand first: Class 1-B, the Support Course, General Studies, Shiketsu and the teachers have some. Everybody else is offered what
  they were offered before.
- **The licence exam of Class 1-B**, a new side story in nine scenes (190). Canon only says that they take it somewhere else and that all
  of them pass; what happens in between is made up to fit. It comes with the new story book.
- **Side stories for a what-if:** one can now wait until its what-if is on. There are none yet.

## What is new in 0.8.4

- **No cuffs that switch a Quirk off.** My Hero Academia has no "Quirk-suppressing" cuffs, mittens, collars or cells. Models know them
  from fan fiction, put them on people and then copy them from reply to reply, mostly in the status panel's Condition line. While
  somebody is being arrested, held or captured, the note beside the scene menu now says what there is: handcuffs, iron blocks that
  enclose both hands, a muzzle, a metal vest, and for the most dangerous the iron maiden, a closed chamber. They hold the body. A Quirk
  that does not need what is blocked still works.
- **Taken back in running chats.** When one of the last three replies has such gear, the note asks the bot to write from now on what the
  thing really is. Whoever wears it has their Quirk again.
- **Your own inventions stay yours.** If your persona, the card, one of your facts, the opening or a message of yours brought such gear
  into the story, the extension leaves it alone. To have it in a story of yours, one line under **Facts** is enough: "The police have
  Quirk-suppressing cuffs." A line that forbids them, or a question about them, does not count as having them.
- **Ordinary questions find their page.** "What do I have to do to get into that school?", "Who pays for the broken windows?", "What
  happens to him now that you caught him?": nobody names the page, so it stayed away, and the bot answered out of its own head (a top
  five of heroes it had made up, for one). The words of your message are now weighed for 43 such subjects, as they already were for
  everyday life: U.A. and its courses, the festivals, internships, licences, hero names and costumes, the ranking, arrest and prison,
  healing, where Quirks come from, other schools, other countries and more. One such page per turn at most, and it takes one of the
  places of the everyday pages, so the prompt does not grow. What you only tell has to be clearer than what you ask.
- **The three lorebooks** of 2027-01-01. The world book names the real gear on its pages, and "restraints", "shackles", "cuffed" or
  "iron maiden" now bring the page; "top heroes" or "top five" bring the ranking. More than two hundred lines in the three books are
  new or corrected, most of them where models like to go wrong: a Nomu is a dead body and nobody can heal it, Twice never learns what
  a destroyed copy saw, Shoto has one Quirk with two halves, Eri cannot give back a Quirk that was stolen, Erasure needs the person in
  front of him and no camera picture, an ordinary hospital has nobody who heals with a Quirk, Koda signs and hardly ever speaks.
  Some were faults of ours: Decay does not stop when Shigaraki lets go, Rewind also reaches whoever stands next to Eri, and Fat Gum
  needs three days to get his bulk back, not hours. The first page of every arc now names the time of year, so that the training camp
  does not slip into June; a story that has come to dates of its own keeps them. Everything else works with the older books.

## What is new in 0.8.3

- **It starts again.** Lumiverse 1.3.0 refused to start 0.8.0, 0.8.1 and 0.8.2 and said: *Extension "mha_story_router" uses blocked
  backend capabilities: direct fetch API usage*. Press **Update**, and **Restart** if it is not running after that. Your settings and
  chats are as you left them. If the extension is not in your list because installing it failed, install it from the link again. (A
  request to SillyTavern's own picture folder had got into the background part. It was never used, but since 1.3.0 Lumiverse does not
  start an extension that has one there. Every version is now checked for this before it is built.)
- **The first reply of a new chat.** Since 1.3.0 Lumiverse does not tell an extension what is on the card. If your first message named
  nobody and nothing from My Hero Academia, the reply came without the lorebooks. The extension now goes by the bot's name.

## What is new in 0.8.2

A second, closer look at how the extension reads a story (router 1.49.2), and at going on in a new chat.

- **Going on in a new chat** takes everything along: a gender swap or a what-if from your first messages, the scenes you have played, a
  battle under way, and the states of people who were not in the last messages.
- **Your context size.** When you change it, the next reply goes by the new one. With Lumiverse's own "Message Limit" switched on, no
  more of the chat is left out than you have set.
- **"Impersonate"** no longer uses up the dossier you have asked for, and a chat with another bot whose card is one short sentence gets
  nothing.
- **The warning about your context size** comes only when the bot's card and the newest part of your chat really no longer fit.
- **Time skips.** What a character tells or plans ("a year later my mother got sick", "On Monday we have a test") is no longer taken for
  one, "1.5 months later" is a month and a half, and a player who wants no skip is not passed on as asking for one.
- **Battles and the scene menu.** Going to another front no longer upsets what comes next, nobody who is dead in your story goes on
  acting elsewhere, a quiet stretch is not led into the middle of a battle that has not begun, and after "a week later" the scene of
  that day comes next.
- **People and the gender swap.** Your own Mina, Kai or Toya stays yours, "Aizawa saved my life" does not bring back the Aizawa from
  before the war, and a girlfriend or a stranger in the first scene turns nobody else into a girl.
- **Small letters.** If you type without capitals, "i call hawks", "i ask mina about it" and "genderbent bakugo" are understood like
  "I call Hawks".

## What is new in 0.8.1

- **Nobody becomes a girl by mistake** (router 1.49.1). 0.8.0 took the F in "A.F.O.", "O.F.A." or "P.L.F.", in the notes the bot keeps
  on people, for "female", and told the bot that this person is a woman. A note of the bot's now counts only where it says so outright,
  and what your persona says of you stands. If a reply in your chat has it wrong, update and have that reply written again: the bot goes
  on with what the chat already says.

## What is new in 0.8.0

No new pages: one long look through everything the extension does, here and in SillyTavern, and a repair of what did not hold.

- **Ready for Lumiverse 1.3.0.** With the books attached, the extension could no longer read your persona and the card there, so
  chats with other bots counted as MHA stories.
- **Chats with other bots get nothing** as long as your books are only in the library and nothing points to MHA. Group chats are told
  by what is said in them.
- **The right persona.** The extension goes by the persona your next reply is written for, and by its newest text.
- **Hidden messages are remembered.** Hiding the older part of a long chat no longer makes the extension forget what has changed.
- **Within your context size.** It leaves out as many of the oldest messages as its pages need, from the first reply of a chat on.
- **It says what is missing:** a permission that is not granted, a lorebook that is missing, old or there twice.
- **Time skips** (router 1.49.0). "The first day of school.", "April." and plain requests such as "Skip to late November" are noticed
  as well, and the bot is told the arc your words, the season or the length of the skip lead to.
- **Battles.** What comes next follows the front you are on, also when it has outrun the book, and no longer rests on a Quirk that is
  stolen or on somebody who is dead in your story. A battle you go back to with "Set stage" starts over.
- **Gender swap.** Far fewer wrong "he" and "she". Taking a swap back in one chat leaves it in the others.
- **The notebook.** "Find a scene" finds scenes again, every setting is explained, and with many pictures the Diary opens at once.

## What is new in 0.7.14

- **Erasure ends with a blink** (router 1.48.2), and not because somebody got out of sight. The rule now stands right beside the
  scene menu while Erasure is in play.
- **Stolen and copied Quirks bring their pages** by themselves when they stand in the status panel.

## What is new in 0.7.13

- **After a jump of days the story picks up in the right place** (router 1.48.1). When two days or more had passed, the bot was
  still told that the first scene of the next chapter comes next, although that one belongs to a day long gone. Now it is the
  scene the book itself sets days later, or the first one that fits what is being played.

## What is new in 0.7.12

- **People come to your front of a battle by themselves** (router 1.48.0). If your story skipped the scenes that bring people in,
  nobody ever came. The bot is now told who is near enough to join you, heroes and villains, where they are and what would bring
  them. Needs the story book that comes with 0.7.12; with an older one everything works as before.

## What is new in 0.7.11

- **Battles with the other fronts switched off** (router 1.47.2). Scenes of another front you have not played no longer count as
  behind the story there either. Nothing changes when "Move the other fronts of a battle on" is on, as it is by default.

## What is new in 0.7.10

- **Scenes the story has gone past stay behind** (router 1.47.1). Scenes already played, or skipped long ago, kept loading because
  their wording fits, and drew the story back. Now they stay out, but for one or two right behind the story, or when your
  message speaks of their event.
- **"What comes next" follows you into the next chapter**, also when you leave one in the middle: once you stand in your own
  practical exam, the matches of the other pairs are off the list.
- The books stay as they are.

## What is new in 0.7.9

- **The story goes on to the next arc by itself** (router 1.47.0). In a story of your own the bot often stayed in an arc that was
  long over, until you wrote "Set stage". Now it is told when an arc's main event is over in your story, and that the next arc
  begins with the next new day or time jump, also in a scene that is not from canon. Arcs that lie weeks apart wait for the date.
- **"Next arc" in the Hero notebook**, on the first page, for when it still does not: it puts the line into your message.
- The books stay as they are.

## What is new in 0.7.8

- **The right Nomu** (router 1.46.0). The bot nearly always writes just "Nomu", and then only a short general page came. Now the
  extension works out which one is meant, from the period, the place and the description: the one at the U.S.J., the three in Hosu,
  the one with the saws at the training camp, Hood, the High-Ends and Near High-Ends of Jaku. The ones from the Kamino warehouse,
  the ordinary ones under the hospital in Jaku and the white ones in Fukuoka have pages of their own.
- For this you need the new characters lorebook (`MHA_CHARACTERS.json`): import it again. With the old one everything stays as it was.

## What is new in 0.7.7

- **Mixed spellings of a name** (router 1.45.2). When the bot wrote "Kyoka Jirou" instead of "Kyoka Jiro" or "Kyouka Jirou", her
  portrait, state and Quirk page did not load. Many other names with a long vowel had the same gap, such as "Itsuka Kendou" or
  "Mezo Shouji". Every usual spelling is found now, in both name orders.

## What is new in 0.7.6

- **The pages arrive on slow computers too.** Lumiverse gives an extension ten seconds to choose the lorebook pages and then goes
  on without it. On a slower computer that is not enough, above all for the first message after a start, and the bot got none of
  the pages. Now the extension checks the finished prompt and adds what is missing itself.
- **The lorebooks need not be attached any more.** It is faster if they are not: attached, Lumiverse hands over all 15,000 entries
  with every message. Import the three books, take them off the character, the chat and the global list, and the extension reads
  them from your library.
- The first message after starting Lumiverse can take a while on a slow computer, because the books are read then.

## What is new in 0.7.5

- **The normal lorebooks work exactly.** Lumiverse drops the number of every entry when it imports a book. With the SillyTavern
  files some place and character pages could therefore be missing or be the wrong ones. The extension now finds the numbers again
  by the entries' titles, so there is only one set of books for SillyTavern and Lumiverse. No need to import anything again.

## What is new in 0.7.4

- **The buttons work again.** With 0.7.3 the notebook, **Pin** and **Check now** could do nothing at all: they waited for a look at the
  chat that Lumiverse does not always answer. Now the extension reads the chat and your MHA lorebooks by itself and shows the result
  at once. Lumiverse is still asked which of the books are switched on, but nothing waits for that any more.

## What is new in 0.7.3

- **"No connection profile found. Create one first."** Up to version 1.1.6 Lumiverse said so under **Check now** and left **Last scan** empty
  when none of your connections was marked as default, even if you were chatting with one. Now the extension names one of yours
  for this look at the chat. Nothing is sent to it.

## What is new in 0.7.2

- **Skipped events no longer stay on offer** (router 1.45.1). If you began something, such as the room contest, and walked away
  from it, its next scenes were offered to the bot again and again, even the day after. Now they go once a night has passed
  in the story, or after six replies without a scene, and the story moves on to what comes after.

## What is new in 0.7.1

- **The picture pack can be added.** It needs the permission `images`, which Lumiverse never gives by itself, so after the
  update to 0.7.0 every picture of the pack was turned away, and the notebook did not say why. Now **Add picture pack** asks for the permission
  in Lumiverse's own window (only the owner or an admin can allow it), and if something still goes wrong, it says what.
- **A version with the pictures inside**, for which you need neither the ZIP nor the permission, see [below](#with-the-pictures-inside).
- **Slow connections.** What the notebook needs of the books now travels a little at a time. Before, it went out in one go,
  and Lumiverse cuts a connection with more than 8 MB waiting.
- On phones that would not let the ZIP be chosen, every file can be chosen now.

## What is new in 0.7.0

- **The Hero notebook**, as in SillyTavern: a comic-style window with seven pages (Now, Story, Map, Characters, Diary, News,
  Settings). Open it with **Open the Hero notebook** in the MHA tab, or with **Hero notebook** in the menu of the message box.
- **The map of Japan.** It shows the country in the period your story is in: what stands, what is in ruins, where the
  fighting is and where you are.
- **Pictures** of people, places and episodes, from the picture pack that is shared beside the extension.
- **The story so far.** If you want, the bot gets a recap from the diary with every reply, and a long chat can go on in a new one.
- **Two new permissions**, `chat_mutation` and `images`. Without them the rest works as before.

## What is new in 0.6.1

- **A battle no longer stands still when your story leaves canon.** While an event is fought on several fronts, the bot
  now says which stage it has reached, also when no scene of the book fits, and the other fronts follow.
- **The menu offers the scenes of the front you are on**, not those of the front whose scene was named last.
- **A front counts as yours only while its people are with you.**

## What is new in 0.6.0

Since 0.5.4, the last version that was published:

- **Everyday pages.** You look for a flat, work a shift behind a counter, sit in a clinic or miss the last train: the
  world book's page on it now comes along, even when nobody names the subject. At most two per reply; the number is in
  the tab's settings (0 switches them off).
- **A battle goes by the story's clock.** When the time in the HUD jumps by half an hour or more, or you write "3 hours
  later", the other fronts go on by that much, and after enough time the battle is over. The scenes in between are not
  offered to the bot any more. **Last scan** says where the battle stands and how much time has passed.
- **The big what-ifs hold together.** If Hood has killed Endeavor in your story, All Might fell at Kamino, Eri was never
  found or Shigaraki sits in prison since the U.S.J., the pages about everybody else no longer have that person at work,
  many people have pages that say what they do now, and the canon scenes that need the person are not offered.
- **Begin with an episode.** Name one in quotation marks in your first message, as in `Start at MHA-05, with "The
  obstacle course".`, and it is loaded for the first reply already.
- **Your own Kai is your own.** A character of yours who shares a first name with somebody from canon no longer brings in
  that person's pages.
- **People come back as they were.** Somebody who was away for a few replies keeps the state the bot had given them.
- **The bot's manual is not a scene.** If the greeting is a page of the bot's manual, the names on it bring no pages in.

The everyday pages and the new pages for the big what-ifs need the lorebooks that are shared together with this version.
With older books everything else works as before.

## What you need

- Lumiverse, with its owner account (only the owner can install extensions).
- The Living World card.
- The three lorebooks (`MHA_CHARACTERS.json`, `MHA_WORLD.json`, `MHA_STORY.json`), the same files as for SillyTavern. If you
  have the Lumiverse edition of an earlier release, that works just as well. **Last scan** says so when a book is an
  older or changed copy. The years long before the story, and memories of them, need all three books
  from 22 December 2026 or later; the other fronts of a battle need the story book from 17 December 2026 or later. The
  side stories, and the states of everyone who got them since, need the books of 23 December 2026. The what-ifs need
  the books shared together with 1.32.2 of the SillyTavern extension (23 December 2026) or later; the gender swap works
  with older ones too, but Shoto was gone through sentence by sentence only for these. The everyday pages, and the new
  pages for the big what-ifs, need the three books that are shared together with this version.

## Install

1. **The extension.** Either:
   - **From GitHub:** in Lumiverse's extension manager, install from this link:

     ```
     https://github.com/S0290/MHA-Story-Router-Lumiverse
     ```

   - **From the zip:** unzip it so that `spindle.json` ends up at
     `<Lumiverse folder>/data/extensions/mha_story_router/spindle.json`, then use **Import local** in the extension
     manager.
2. **Permissions.** Allow the seven it asks for. Lumiverse does not give all of them by itself, and an update can bring new
   ones, so look there again after updating:
   - `generation` — to see the lorebook entries just before each reply and pick from them;
   - `interceptor` — to add the scene menu, the state menu, the other fronts of a battle and your facts to the
     prompt;
   - `chats` — to tell which chat is open, and to keep this chat's era, pins and facts, and the notes you have
     struck out, in the chat;
   - `world_books` — read only: to read the MHA books in your library. Without it nothing of them reaches the bot
     unless you attach all three, and even then the first reply after Lumiverse starts may come without routing
     (see below).

   - `personas` — to read the name and the description of the persona you are using. Lumiverse's permission covers
     changing personas too; the extension only reads. Without it the bot asks whom you play even when your persona says
     so, and your persona does not help to tell whether a chat is an MHA story.
   - `chat_mutation` — for the notebook: to read the chat as it is right now, older and hidden messages included. It
     writes in one case only, when you press **Go on here** in a new chat: then it copies the last messages of your old
     chat there, hides the new chat's greeting and leaves the old chat as it is. Without it the diary goes by the messages
     the last reply was sent with.
   - `images` — for the notebook: to keep the pictures you add with your Lumiverse images, to show them and to remove
     them again. It lists your images to find its own (their names begin with `MHA-`) and does not touch the others.

   The character's description is read through Lumiverse's own macros (`{{description}}` and so on), which need no
   permission; from 1.3.0 on Lumiverse keeps it back, and the bot's name has to do. Both are used to see whom you play and
   whether the chat is an MHA story, and go nowhere.
3. **The books.** Import the three books as world books. Attaching them is not needed, and replies start sooner if you
   do not: the extension reads them from your library and uses them in chats with this bot only.
4. Open the **MHA** tab in the side drawer. After your next message it shows what was picked.

## The MHA tab

Everything the SillyTavern panel and slash commands did is in the tab:

| SillyTavern | Lumiverse tab |
| --- | --- |
| Settings panel | **Settings** (same settings, same defaults; kept per user) |
| `/mha-era MHA-09`, `/mha-era auto` | **Era** box (empty = automatic) |
| `/mha-pin`, `/mha-unpin` | **Find a scene to pin**, then **Pin** / **Unpin** |
| Facts box, `/mha-fact` | **Facts of this story**, one per line |
| `/mha-changed` | The list under the facts: whom you play and what your story has changed, as the bot has noted it, with **Not right**, **Strike out** and **Restore** |
| Gender swap field, `/mha-swap Shoto Todoroki = Shoko` | **Gender swap (one person per line)**, with a description after a `;` if you like, and **In every chat**; what your persona, your facts or the chat say of somebody is listed under it, with **Remove** and **Undo** |
| What-ifs, `/mha-whatif Magne lives` | **What-ifs**: those that hold and where each comes from, with **Remove** and **Undo**, and a menu to add one. They switch themselves on when the chat shows them; that can be turned off there |
| `/mha-dossier Mirko` | **Send a dossier with the next reply** (asking in your message, "Show me the full dossier on Mirko", works as before) |
| `/mha-story`, status | **Last scan**, and **Check now** to look at the chat without sending anything (during a battle it also shows the event, its step, the time that has passed and the fronts sent) |

Era, pins, facts, what-ifs and gender swaps belong to the chat and are kept in its data, as in SillyTavern. With **In every
chat** ticked, the lines of the gender swap are kept with your settings and count in every chat that has none of its own.

How the two work is explained in the SillyTavern extension's README under
[What-ifs](https://github.com/S0290/MHA-Story-Router#what-ifs) and
[Gender swap](https://github.com/S0290/MHA-Story-Router#gender-swap).

## The Hero notebook

| Page | What is on it |
| --- | --- |
| **Now** | Where you are, who is in the scene, what goes on elsewhere, what the last reply got from the books. In a new chat the quick start is here, which writes the first message for you |
| **Story** | The periods, the scenes of the current one with **Pin**, your facts, and what your story has changed |
| **Map** | Japan in the period of your story, or in another one. Press a pin to read what the place is like. You can set a place or the whole country to what it is in your story. This is for you only: nothing of the map goes to the bot, so it costs no tokens |
| **Characters** | Your hero license, gender swaps, what-ifs, dossiers |
| **Diary** | What has happened, chapter by chapter, with a search, people, stars and numbers; **Keep the story** saves it as a file |
| **News** | A newspaper of your story's days |
| **Settings** | Everything from the tab's settings, the look, the pictures |

The first time after Lumiverse is opened, the notebook takes a few seconds, because about 10 MB of the books travel to
the page. After that it opens at once.

**Pictures.** On the Settings page press **Add picture pack** and choose the ZIP as it is. Lumiverse asks whether the extension
may use images; its owner or an admin has to allow that. The pictures are kept with your Lumiverse images (about 1,900 of them, 94 MB). Single pictures of your own can be added too; the page says how to name them.

### With the pictures inside

There is a second version of the extension that already has all the pictures in it. Remove the extension in Lumiverse's extension
manager, paste the same link again, choose the branch **with-pictures** and install. The download is about 100 MB and may take some
minutes. Switching the branch of an extension that is already there works on a fast connection only, because Lumiverse gives up on it after
30 seconds. Pictures you add yourself are shown in place of the ones inside.

If Lumiverse runs on your own computer, you can do the same by hand: unpack the picture pack so that its three folders end up in
`<Lumiverse folder>/data/extensions/mha_story_router/repo/dist/pictures`, then restart Lumiverse. They stay there when the
extension is updated.

**Continue in a new chat.** Extensions cannot open a chat in Lumiverse, so it takes one step more than in SillyTavern: press
**Continue in a new chat** on the page Diary, open a new chat with the same bot, open the notebook there and press **Go on here**.

**What is not there:** the bar above the chat, because Lumiverse has no place for it. What it says is on the page Now.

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
- **Switching personas in the middle of a chat** does not make the bot ask again whom you play: Lumiverse does not tell
  extensions which persona wrote an earlier message. The extension does go by the persona your next reply is written
  for. Press **Not right** beside the line that says whom you play.
- **What is looked at to tell an MHA chat** leaves out the main prompt, a lorebook inside the card and a character's own
  author's note, which extensions cannot read here.
- **Card tags and creator's notes** cannot be read, so they do not tell an MHA chat from any other here. The name, the
  description, the scenario, the example messages and the card's instructions can.
- **Group chats** are told by their messages, your persona and the chat's author's note, because the macros give one
  character's card only.
- **Hidden messages** count when the books are attached and the extension reads the last few messages (Lumiverse then
  gives extensions every message without saying which are hidden). In SillyTavern, and here with the books only in your
  library, they are skipped there. They always count when it looks at how far the story has come.
- **Context size.** Lumiverse shortens the chat to your preset's context size before the extension adds its pages. So the
  extension leaves out as many of the oldest messages as it takes to stay within that size (the last eight always stay).
  Lumiverse tells it the size with each reply, and it keeps that for the first reply of your next chat. Only the very first
  reply after installing has nothing to go by: leave some room above your chat there.
- Every reply, Lumiverse hands the extension all ~15,000 entries of the three books; expect a fraction of a second
  for that on each reply.

## Reporting problems

Say what happened, which era, and copy the **Last scan** text from the tab. Lumiverse's version and the date of
your lorebooks help too.

## Building

`dist/` is built from `lib/` and `src/` with Node (no other tools):

```
node tools/bundle.mjs
```

It writes nothing when the result holds something Lumiverse does not let an extension do, such as a request to the web in the
background part (the list is in `tools/allowed.mjs`; `node tests/allowed.mjs` checks the list itself and `dist/`).

`tools/desk.mjs` takes the notebook out of the SillyTavern extension (`node --expose-internals tools/desk.mjs <its folder>`): it
copies the modules and cuts the notebook's share out of its `index.js` into `lib/desk.js`.

`tools/numbers.mjs` writes the table of entry numbers (`src/numbers.js`) from the three lorebooks. Run it for every new edition of
the books, before `tools/bundle.mjs`.

`tools/lumiverse-books.mjs` makes the Lumiverse edition of a book from the SillyTavern file:

```
node tools/lumiverse-books.mjs MHA_STORY.json books/MHA_STORY.json
```

`tests/` compares the port with the SillyTavern extension on recorded chats and, with `WRITTEN=1`, on written scenes (`parity.mjs`) and checks the tab and
its requests (`flows.mjs`); both need a SillyTavern folder with the books, the extension and MHA chats
(`ST_USER_DIR`). `WORLDS_DIR` and `EXT_DIR` name another folder for the books and the extension.

## License

MIT, as the SillyTavern extension. The fonts Bangers and Font Awesome Free have licenses of their own, see
[assets/FONTS.txt](assets/FONTS.txt).
