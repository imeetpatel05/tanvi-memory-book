// Little quotes for the bride, shown between sections, in the wishes slideshow
// and on the daily countdown card. {name} becomes her first name.
// The owner can add their own (Studio → Details → "Little quotes", one per line);
// those come first.
const Quotes = (() => {
  const BUILT_IN = [
    'Two hearts, one beautiful forever.',
    'May your home always be full of laughter, chai and love.',
    '{name}, you were always the light of our home. Now go light up another.',
    "Love isn't found, it's built — one small kindness at a time.",
    'Seven rounds, seven promises, a lifetime of togetherness.',
    'Distance from home is just a road. Love from home has no end.',
    'Hold hands through the hard days, dance through the good ones.',
    'Here’s to the little moments that become the biggest memories.',
    'Some people make the world brighter just by being in it. That’s you, {name}.',
    'The heart knows its home long before the feet find it.',
    'Laugh often, forgive quickly, and never stop dating each other.',
    'From our little girl to a beautiful bride. Where did the years go?',
    'May your story be long, your arguments short, and your love endless.',
    'Wherever you go, you carry all of us in your heart.',
    'A new name, a new home, the same beautiful soul.',
    'Your smile has always been our favourite festival.',
    'Love is in the small things: a warm cup handed over, a hand held in a crowd.',
    'The mehndi will fade. The love will only deepen.',
    'May you always find your way back to each other.',
    'Today a bride, forever our little {name}.',
    'Grow old together, but never grow up.',
    'Every countdown has a happy ending. This one has a wedding.',
    'Be each other’s calm in every storm.',
    'Two families, one big heart.',
    'May every morning start with a smile and every night end with a prayer.',
    'A daughter’s goodbye is never a goodbye — just more people to love her.',
    'Marry your best friend, and every day feels like a sleepover.',
    'Love grows best in the garden of patience.',
    'Count the memories, not the days. Well… maybe the days too.',
    'May your love be as bright as the lights on your wedding night.',
  ];

  function list(settings) {
    const name = firstName(settings?.brideName) || 'you';
    const own = String(settings?.quotes || '').split('\n').map((q) => q.trim()).filter(Boolean);
    return [...own, ...BUILT_IN].map((q) => q.replaceAll('{name}', name));
  }

  // Days since 1 Jan 2020 (local time): a new quote every day, the same one all day.
  const dayNumber = (d = new Date()) => Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2020, 0, 1)) / 86400000);

  // The k-th quote for today (k = 0, 1, 2… gives different quotes on the same day).
  function ofDay(settings, k = 0) {
    const all = list(settings);
    return all[(dayNumber() * 7 + k) % all.length];
  }

  return { list, ofDay, dayNumber };
})();
