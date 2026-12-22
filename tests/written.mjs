// Written scenes for what recorded chats may not contain: a phone call, a text thread, a memory during a present
// scene, a flashback that is played out and left again, and stories that begin long before U.A.
// parity.mjs plays them with WRITTEN=1. `want` is what the note or the story text has to hold for the scene to
// have been a test of anything.
const greet = { is_user: false, mes: 'Welcome to the Living World. Every arc is yours to walk into. Choose a stage, a role and a place.' };
const me = mes => ({ is_user: true, mes });
const bot = (era, place, scene, prose, cast, code, states = '') => ({ is_user: false, mes: `### WORLD STATE ###\n**Time:** Evening\n**Location:** ${place}\n**Scene:** ${era} — ${scene}\n***\n\n${prose}\n\n<!-- MHA_CURRENT ${era} | Scene=${code}; ${states}Cast: ${cast} -->` });
const fest = (code, scene, prose) => bot('MHA-05', 'Sports Festival Stadium, the upper stands', scene, prose, 'Dabi, Shoto Todoroki, Endeavor', code, 'Dabi=DB05; ');
const lead = [greet, me('I play Dabi. I am in the crowd at the U.A. Sports Festival, hood up, to look at Endeavor and his boy.'), fest('08.01', 'the final tournament begins', '*Midnight cracks her whip. Below, Shoto Todoroki walks into the ring, and the left side of him is on fire.*')];
const flash = me('*A flashback takes me. I am small again. I am Toya, and I run at baby Shoto in mother\'s lap with my arms on fire.*');
const past = bot('MHA-VIG-FB-06', 'The Todoroki house', 'Toya and the baby', '*Your arms are small and they are burning. Rei has the baby in her lap. Enji is in the doorway.*', 'Toya Todoroki, Shoto Todoroki, Rei Todoroki, Enji Todoroki', '02.01', 'Dabi=DB01; Return=MHA-05 08.01; ');
const start = [greet, me('I am a first-year in Class 1-A.')];
const dorm = (prose, cast = '{{user}}') => bot('MHA-13', 'Heights Alliance, the player\'s room', 'an evening at the dorms', prose, cast, 'none');

export const written = {
    'a call': { chat: [...start, dorm('*The call connects on the second ring. Aizawa\'s voice comes through flat and tired.*\n\n"You have thirty seconds."'), me('"Sir, it\'s about tomorrow."')], person: 'Shota Aizawa' },
    'a text thread': { chat: [...start, dorm('*Your phone buzzes on the desk.*\n\n**Ochaco Uraraka — 21:08:** are you still awake?? i can hear mina through the wall'), me('*I type back.* "Barely."')], person: 'Ochaco — persistent core' },
    'a memory in the present': { chat: [...lead, flash], want: /\[A memory: this happened years before[\s\S]*|goes back to MHA-VIG-FB-06 02\.01/ },
    'a memory asked for in a few words': { chat: [...lead, me('I get a flashback of me trying to kill infant Shoto.')], want: /goes back to MHA-VIG-FB-06 02\.01/ },
    'inside a flashback': { chat: [...lead, flash, past, me('*LOOK AT ME! I scream at him, and I throw myself at the baby.*')], want: /MHA-VIG-FB-06/ },
    'leaving a flashback': { chat: [...lead, flash, past, me('*And then the stadium is back. I am holding on to the rail.* Return from flashback.')], want: /The flashback is over and the scene is back in MHA-05/ },
    'All For One as a boy': { chat: [greet, me('I want to play All For One in his childhood years, with his little brother Yoichi, before he rules anything.')], want: /MHA-VIG-FB-03/ },
    'the Shimura house': { chat: [greet, me('Pre-UA years: I am a new neighbour of the Shimura family and meet little Tenko and Hana.')], want: /MHA-VIG-FB-05/ },
    'an ordinary beginning': { chat: [greet, me('I am a first-year in Class 1-A on the first day at U.A.')] },
};
