/**
 * LedgerMate – Daily Financial Wisdom Engine (100 Short Deep-Meaning Quotes)
 * ───────────────────────────────────────────────────────────────────────────
 * Serves one randomized, non-repeating financial principle quote each day
 * on app launch and allows cycling fresh random wisdom anytime on demand.
 *
 * Exposes: window.LM_FinancialQuotes (and CommonJS module.exports)
 * ───────────────────────────────────────────────────────────────────────────
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'lm_daily_quote_v1';

  var QUOTES = [
    { q: 'Wealth is the income you do not spend, given time to breathe.', a: 'Morgan Housel', tag: 'Saving' },
    { q: 'Do not save what is left after spending; spend what is left after saving.', a: 'Warren Buffett', tag: 'Discipline' },
    { q: 'Price is what you pay; value is what quietly compounds for decades.', a: 'Warren Buffett', tag: 'Value' },
    { q: 'The biggest dividend of money is control over your own time.', a: 'Morgan Housel', tag: 'Freedom' },
    { q: 'Buy assets that pay your bills before buying luxuries that create them.', a: 'Rich Dad Principle', tag: 'Assets' },
    { q: 'A budget is not a cage; it is permission to spend without regret.', a: 'Modern Stoic', tag: 'Budgeting' },
    { q: 'Compounding never rewards impatience; it rewards uninterrupted years.', a: 'Charlie Munger', tag: 'Compounding' },
    { q: 'Debt mortgages tomorrow’s freedom for yesterday’s impulse.', a: 'Proverb', tag: 'Debt Freedom' },
    { q: 'Margin of safety exists for the risks nobody predicted.', a: 'Benjamin Graham', tag: 'Safety' },
    { q: 'Frugality is not deprivation; it is refusing to trade life hours lightly.', a: 'Thoreau', tag: 'Mindfulness' },
    { q: 'It is not how much you earn, but how much peace your savings buy.', a: 'Proverb', tag: 'Peace' },
    { q: 'Track every rupee humbly; neglected leaks sink proud ships.', a: 'Benjamin Franklin', tag: 'Clarity' },
    { q: 'Emergency funds turn financial crises into minor inconveniences.', a: 'Personal Finance', tag: 'Resilience' },
    { q: 'Rich is loud cash flow; wealthy is silent freedom.', a: 'Morgan Housel', tag: 'Perspective' },
    { q: 'Never test the depth of water with both feet.', a: 'Warren Buffett', tag: 'Risk' },
    { q: 'Time in the market beats timing the noise of the crowd.', a: 'Kenneth Fisher', tag: 'Investing' },
    { q: 'Interest never sleeps: make sure you are collecting it, not paying it.', a: 'Proverb', tag: 'Compounding' },
    { q: 'Beware little expenses; a small leak slowly empties a reservoir.', a: 'Benjamin Franklin', tag: 'Awareness' },
    { q: 'Your lifestyle should lag two steps behind your income growth.', a: 'Wealth Rule', tag: 'Discipline' },
    { q: 'The chains of habit stay too light to feel until too heavy to break.', a: 'Samuel Johnson', tag: 'Habits' },
    { q: 'Enough is an anchor; greed keeps moving the shore.', a: 'John Bogle', tag: 'Contentment' },
    { q: 'He who buys what he does not need steals from his future self.', a: 'Swedish Proverb', tag: 'Intent' },
    { q: 'Markets transfer wealth from the impatient to the patient.', a: 'Warren Buffett', tag: 'Patience' },
    { q: 'Risk comes from not understanding what your money is doing.', a: 'Warren Buffett', tag: 'Knowledge' },
    { q: 'An investment in knowledge still pays the highest real interest.', a: 'Benjamin Franklin', tag: 'Growth' },
    { q: 'Liquidity is courage when opportunity arrives during panic.', a: 'Seth Klarman', tag: 'Cashflow' },
    { q: 'Cut noise, automate savings, and let boring consistency win.', a: 'John Bogle', tag: 'Systems' },
    { q: 'Compare yourself only to yesterday’s net worth, not a neighbor’s car.', a: 'Stoic Rule', tag: 'Humility' },
    { q: 'True luxury is waking up owing nothing to anyone.', a: 'Seneca', tag: 'Independence' },
    { q: 'When cash flow is clear, anxiety loses half its power.', a: 'LedgerMate', tag: 'Clarity' },
    { q: 'Small daily surpluses outperform rare windfalls.', a: 'Chanakya', tag: 'Consistency' },
    { q: 'Protect the downside ruthlessly; the upside knows how to compound itself.', a: 'Mohnish Pabrai', tag: 'Protection' },
    { q: 'Insurance looks expensive until the single day you need it.', a: 'Risk Wisdom', tag: 'Safety' },
    { q: 'Your net worth reflects your habits multiplied by time.', a: 'Atomic Wealth', tag: 'Habits' },
    { q: 'Earn with curiosity, save with conviction, spend with joy.', a: 'LedgerMate', tag: 'Balance' },
    { q: 'Borrowing for status buys strangers’ applause at 18% interest.', a: 'Naval Ravikant', tag: 'Wisdom' },
    { q: 'Diversification is humility written into your portfolio.', a: 'John Templeton', tag: 'Allocation' },
    { q: 'The safest raise you can give yourself is ending wasteful subscriptions.', a: 'Cashflow Rule', tag: 'Efficiency' },
    { q: 'Make money a quiet servant, never an anxious master.', a: 'Francis Bacon', tag: 'Mindset' },
    { q: 'Pay your future self first, every single paycheck.', a: 'George Clason', tag: 'Priority' },
    { q: 'The cost of a thing is the life you exchange for it.', a: 'Henry David Thoreau', tag: 'Perspective' },
    { q: 'Volatility is the admission fee for long-term wealth.', a: 'Morgan Housel', tag: 'Temperament' },
    { q: 'No one goes broke taking calm, steady compounding for twenty years.', a: 'Charlie Munger', tag: 'Patience' },
    { q: 'Spend lavishly on what lifts your life; cut mercilessly what merely impresses.', a: 'Ramit Sethi', tag: 'Priorities' },
    { q: 'Simplicity in personal finance beats clever complexity every time.', a: 'John Bogle', tag: 'Simplicity' },
    { q: 'Credit cards are razor-sharp tools: pay in full or never swipe.', a: 'Credit Rule', tag: 'Credit' },
    { q: 'Financial stress shrinks the moment numbers leave your head onto paper.', a: 'Clarity Rule', tag: 'Tracking' },
    { q: 'Wealth grows in proportion to the problems you quietly solve.', a: 'Naval Ravikant', tag: 'Value' },
    { q: 'Don’t interrupt compounding without a truly worthy reason.', a: 'Charlie Munger', tag: 'Compounding' },
    { q: 'Prosperity belongs to the disciplined planner, not the loudest forecaster.', a: 'Peter Lynch', tag: 'Planning' },
    { q: 'You cannot manage what you refuse to measure honestly.', a: 'Peter Drucker', tag: 'Discipline' },
    { q: 'Moderation turns ordinary salaries into extraordinary reserves.', a: 'Stoic Proverb', tag: 'Temperance' },
    { q: 'Good financial decisions look dull today and brilliant in ten years.', a: 'Wealth Principle', tag: 'Horizon' },
    { q: 'Chasing fast returns is the quickest way to start over.', a: 'Benjamin Graham', tag: 'Risk' },
    { q: 'Keep fixed costs light so your choices can stay bold.', a: 'Freedom Rule', tag: 'Flexibility' },
    { q: 'A rainy day fund buys shelter before the storm begins.', a: 'Proverb', tag: 'Preparedness' },
    { q: 'Reconcile small truths weekly so surprises never grow old.', a: 'LedgerMate', tag: 'Auditing' },
    { q: 'Taxes saved legally compound alongside capital invested wisely.', a: 'Tax Wisdom', tag: 'Tax' },
    { q: 'Money is a magnifying glass: build character alongside capital.', a: 'Aristotle', tag: 'Character' },
    { q: 'Patience pays an invisible yield no market ticker shows.', a: 'Howard Marks', tag: 'Patience' },
    { q: 'Zero EMIs on depreciating wants accelerates every goal.', a: 'Debt Rule', tag: 'Debt Freedom' },
    { q: 'The goal of investing is not beating friends; it is funding your goals.', a: 'Goal Rule', tag: 'Purpose' },
    { q: 'Cash reserves keep bad weeks from forcing bad sales.', a: 'Morgan Housel', tag: 'Buffer' },
    { q: 'Own the businesses you understand, hold through the noise you survive.', a: 'Peter Lynch', tag: 'Conviction' },
    { q: 'Every rupee has a job: give yours direction before payday fades.', a: 'Planning', tag: 'Intent' },
    { q: 'True wealth is waking up unhurried on a Monday morning.', a: 'Naval Ravikant', tag: 'Freedom' },
    { q: 'A calm plan beats clever guesses whenever uncertainty rises.', a: 'Howard Marks', tag: 'Strategy' },
    { q: 'Teach your money patience before asking it for speed.', a: 'Proverb', tag: 'Patience' },
    { q: 'High income hides chaos; high savings rate creates strength.', a: 'Wealth Math', tag: 'Savings' },
    { q: 'When you live below your means, your means keep growing.', a: 'Proverb', tag: 'Growth' },
    { q: 'The best portfolio is the one you can sleep beside peacefully.', a: 'Asset Rule', tag: 'Peace' },
    { q: 'Treat windfalls like rare rain: store most, enjoy a little.', a: 'Stewardship', tag: 'Windfalls' },
    { q: 'Avoid debt that buys appearances; embrace skills that earn autonomy.', a: 'Naval Ravikant', tag: 'Skills' },
    { q: 'Consistency on ordinary days builds fortunes on remarkable days.', a: 'LedgerMate', tag: 'Routine' },
    { q: 'Inflation taxes idle cash slowly; productive assets preserve purchasing power.', a: 'Economics', tag: 'Inflation' },
    { q: 'A written goal converts a vague wish into an actionable timeline.', a: 'Planning', tag: 'Goals' },
    { q: 'Look twice at recurring charges; one year multiplies every month by twelve.', a: 'Cashflow', tag: 'Awareness' },
    { q: 'Calm investors profit from others’ urgency without catching their panic.', a: 'Benjamin Graham', tag: 'Temperament' },
    { q: 'Rebalance with discipline: trim euphoria, nourish neglected value.', a: 'Allocation', tag: 'Rebalancing' },
    { q: 'Time heals small market mistakes; high leverage magnifies small ones.', a: 'Risk Rule', tag: 'Leverage' },
    { q: 'Know what is enough so success never feels like a treadmill.', a: 'Stoic Wisdom', tag: 'Enough' },
    { q: 'Frugality frees generosity: save from excess to give when it matters.', a: 'Wisdom', tag: 'Generosity' },
    { q: 'Your emergency fund is silent insurance for your peace of mind.', a: 'Resilience', tag: 'Safety' },
    { q: 'Read terms before signing; clarity upfront saves regret downstream.', a: 'Due Diligence', tag: 'Care' },
    { q: 'Compounding begins slowly, feels invisible, then changes everything at once.', a: 'Growth Curve', tag: 'Compounding' },
    { q: 'Measure purchases against hours of work, not mere rupees on a tag.', a: 'Perspective', tag: 'Mindfulness' },
    { q: 'Steady SIPs automate courage when headlines sound frightening.', a: 'SIP Rule', tag: 'Automation' },
    { q: 'An uncluttered ledger reveals where your life is actually going.', a: 'LedgerMate', tag: 'Clarity' },
    { q: 'Build income streams while your main career still gives you shelter.', a: 'Resilience', tag: 'Optionality' },
    { q: 'Protect nominees and records today as an act of love.', a: 'Family ICE', tag: 'Legacy' },
    { q: 'Wait twenty-four hours before any unplanned want.', a: 'Impulse Rule', tag: 'Self-Control' },
    { q: 'Good debt grows capacity; toxic debt shrinks choices.', a: 'Credit Rule', tag: 'Debt' },
    { q: 'Keep fees low—tiny percentages silently compound against you too.', a: 'John Bogle', tag: 'Costs' },
    { q: 'Celebrate milestones along the debt-free road; momentum feeds discipline.', a: 'Motivation', tag: 'Milestones' },
    { q: 'Financial independence begins the day passive income covers calm living.', a: 'FIRE Rule', tag: 'Freedom' },
    { q: 'Let your portfolio reflect your goals, not this week’s news.', a: 'Asset Plan', tag: 'Focus' },
    { q: 'Silence lifestyle creep early and wealth becomes inevitable.', a: 'Saving Rule', tag: 'Discipline' },
    { q: 'Every rupee saved today buys a brick in tomorrow’s freedom.', a: 'Proverb', tag: 'Freedom' },
    { q: 'Plan for surprises before they happen; peace prefers preparation.', a: 'Chanakya', tag: 'Foresight' },
    { q: 'Wealth is built quietly between paydays, one thoughtful choice at a time.', a: 'LedgerMate', tag: 'Mastery' }
  ];

  function _localDateKey() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function _readStore() {
    try {
      if (typeof localStorage === 'undefined') return null;
      var raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function _writeStore(obj) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
      }
    } catch (_) {}
  }

  function _pickRandomUnseenIndex(seenList, excludeIdx) {
    var seenSet = {};
    if (Array.isArray(seenList)) {
      seenList.forEach(function (n) { seenSet[Number(n)] = true; });
    }
    var candidates = [];
    for (var i = 0; i < QUOTES.length; i++) {
      if (!seenSet[i] && i !== excludeIdx) candidates.push(i);
    }
    if (!candidates.length) {
      for (var j = 0; j < QUOTES.length; j++) {
        if (j !== excludeIdx) candidates.push(j);
      }
    }
    return candidates[Math.floor(Math.random() * candidates.length)] || 0;
  }

  function _formatOut(idx) {
    var safeIdx = (Number.isInteger(idx) && idx >= 0 && idx < QUOTES.length) ? idx : 0;
    var item = QUOTES[safeIdx];
    return {
      q: item.q,
      a: item.a,
      tag: item.tag,
      index: safeIdx,
      total: QUOTES.length
    };
  }

  function getDailyQuote(forceDateKey) {
    var today = forceDateKey || _localDateKey();
    var saved = _readStore();
    if (saved && saved.date === today && typeof saved.index === 'number' && saved.index >= 0 && saved.index < QUOTES.length) {
      return _formatOut(saved.index);
    }
    var seen = (saved && Array.isArray(saved.seen)) ? saved.seen.slice() : [];
    if (seen.length >= QUOTES.length - 1) seen = [];
    var prevIdx = saved && typeof saved.index === 'number' ? saved.index : -1;
    var nextIdx = _pickRandomUnseenIndex(seen, prevIdx);
    seen.push(nextIdx);
    _writeStore({ date: today, index: nextIdx, seen: seen });
    return _formatOut(nextIdx);
  }

  function nextRandomQuote() {
    var today = _localDateKey();
    var saved = _readStore() || { date: today, index: 0, seen: [] };
    var seen = Array.isArray(saved.seen) ? saved.seen.slice() : [];
    if (seen.length >= QUOTES.length - 1) seen = [];
    var nextIdx = _pickRandomUnseenIndex(seen, saved.index);
    seen.push(nextIdx);
    _writeStore({ date: today, index: nextIdx, seen: seen });
    return _formatOut(nextIdx);
  }

  var api = {
    QUOTES: QUOTES,
    count: function () { return QUOTES.length; },
    getDailyQuote: getDailyQuote,
    nextRandomQuote: nextRandomQuote
  };

  if (root) root.LM_FinancialQuotes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
