const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appDir = path.resolve(process.env.BARCA_APP_DIR || path.join(__dirname, '../../../app'));
const readAppFile = name => fs.readFileSync(path.join(appDir, name), 'utf8');

class Element {
  constructor(text = '') {
    this.textContent = text;
    this.value = '';
    this.dataset = {};
    this.hidden = false;
    this.attributes = {};
    this.listeners = {};
    this.children = [];
    this.classList = {
      values: new Set(),
      toggle: (name, force) => {
        if (force) this.classList.values.add(name);
        else this.classList.values.delete(name);
      },
      remove: name => this.classList.values.delete(name)
    };
  }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  querySelector(selector) { return this.selectors?.[selector] || null; }
  append(child) { this.children.push(child); }
  focus() { this.focused = true; }
  click() { this.listeners.click?.({ target: this }); }
}

function makeHomepage() {
  const filters = ['all', 'transfers', 'matches', 'club-news'].map(category => {
    const button = new Element(category === 'club-news' ? 'Club News' : category[0].toUpperCase() + category.slice(1));
    button.dataset.category = category;
    button.setAttribute('aria-pressed', String(category === 'all'));
    return button;
  });
  const featureHeading = 'Under the lights, a night that brought the whole city together';
  const feature = new Element();
  feature.selectors = {
    h3: new Element(featureHeading),
    '.feature-copy>p:not(.story-meta)': new Element('Supporters turned the fixture into a memory for the whole season.')
  };
  const cards = [
    ['academy', 'The academy’s next chapter is already taking shape', 'A new generation finds its voice.', 'club-news'],
    ['city', 'A city that wears its colours in every season', 'Neighbourhood cafés share the tradition.', 'club-news'],
    ['ritual', 'The little matchday rituals that feel like home', 'Scarves and old songs make it personal.', 'matches'],
    ['fictionalMidfielder', 'Fictional transfer story: Mateo Soler’s imagined midfield move', 'A fictional sample features an invented player.', 'transfers'],
    ['fictionalWinger', 'Fictional transfer story: a new wide role for Júlia Vela', 'A made-up transfer tale.', 'transfers']
  ].map(([id, title, description, category]) => {
    const card = new Element();
    card.dataset.category = category;
    card.selectors = {
      'h3': new Element(title),
      '.card-copy>p:not(.story-meta)': new Element(description)
    };
    card.articleId = id;
    card.selectors['a[href*="article.html?id="]'] = { href: `article.html?id=${id}` };
    return card;
  });
  const menu = new Element();
  menu.setAttribute('aria-expanded', 'false');
  const nav = new Element();
  const search = new Element();
  const noStories = new Element('No stories match your search and selected category.');
  const status = new Element();
  const document = {
    querySelector: selector => ({ '.menu-toggle': menu, '.nav-links': nav, '.featured-story': feature,
      '.no-stories': noStories, '.filter-status': status, '#news-search-input': search }[selector]),
    querySelectorAll: selector => selector === '.category-filter' ? filters : selector === '.story-card' ? cards : [],
    createElement: () => new Element()
  };
  const window = {
    articles: {
      lights: { category: 'MATCHDAY' }, academy: { category: 'ACADEMY' }, city: { category: 'CULTURE' },
      ritual: { category: 'MATCHDAY' }, fictionalMidfielder: { category: 'FICTIONAL TRANSFERS' },
      fictionalWinger: { category: 'FICTIONAL TRANSFERS' }
    },
    location: { href: 'https://example.test/index.html' },
    innerWidth: 1024,
    addEventListener() {}
  };
  vm.runInNewContext(readAppFile('script.js'), { document, window, URL });
  return { filters, feature, cards, search, noStories, status };
}

function renderArticle(id) {
  const title = new Element();
  const category = new Element();
  const author = new Element();
  const readTime = new Element();
  const summary = new Element();
  const content = new Element();
  const location = { search: `?id=${encodeURIComponent(id)}`, replace(url) { this.replaced = url; } };
  const document = {
    title: '',
    querySelector: selector => ({ '#article-title': title, '#article-category': category,
      '#article-author': author, '#article-read-time': readTime, '#article-summary': summary,
      '#article-content': content }[selector]),
    createElement: () => new Element()
  };
  const window = { location, articles: {} };
  vm.runInNewContext(readAppFile('articles.js'), { window });
  vm.runInNewContext(readAppFile('article.js'), { window, document, URLSearchParams });
  return { document, title, category, author, summary, content, location, window };
}

test('homepage and article templates contain their main rendered regions', () => {
  const home = readAppFile('index.html');
  const detail = readAppFile('article.html');
  assert.match(home, /<main id="main">/);
  assert.match(home, /id="hero-title"/);
  assert.match(home, /id="news-grid"/);
  assert.equal((home.match(/class="story-card"/g) || []).length, 5);
  assert.match(detail, /id="article-title"/);
  assert.match(detail, /id="article-summary"/);
  assert.match(detail, /id="article-content"/);
  const rendered = renderArticle('academy');
  assert.match(rendered.title.textContent, /academy/i);
  assert.equal(rendered.category.textContent, 'ACADEMY');
  assert.equal(rendered.content.children.length, 3);
  assert.match(rendered.document.title, /Barça News/);
});

test('article links navigate to a matching rendered detail page', () => {
  const home = readAppFile('index.html');
  const links = [...home.matchAll(/href="article\.html\?id=([^"]+)"/g)].map(match => match[1]);
  assert.ok(links.length >= 6);
  for (const id of new Set(links)) {
    const rendered = renderArticle(id);
    assert.ok(rendered.title.textContent, `expected detail title for ${id}`);
    assert.equal(rendered.location.replaced, undefined);
  }
});

test('category filtering displays only stories in the selected category', () => {
  const page = makeHomepage();
  page.filters.find(button => button.dataset.category === 'matches').click();
  assert.equal(page.feature.hidden, false);
  assert.deepEqual(page.cards.filter(card => !card.hidden).map(card => card.articleId), ['ritual']);
  assert.equal(page.noStories.hidden, true);
});

test('search is case-insensitive', () => {
  const page = makeHomepage();
  page.search.value = 'MATEO';
  page.search.listeners.input();
  assert.deepEqual(page.cards.filter(card => !card.hidden).map(card => card.articleId), ['fictionalMidfielder']);
});

test('search and category filters work together', () => {
  const page = makeHomepage();
  page.filters.find(button => button.dataset.category === 'transfers').click();
  page.search.value = 'JúLIA';
  page.search.listeners.input();
  assert.deepEqual(page.cards.filter(card => !card.hidden).map(card => card.articleId), ['fictionalWinger']);
  assert.equal(page.noStories.hidden, true);
});

test('no-results message appears when nothing matches', () => {
  const page = makeHomepage();
  page.search.value = 'no such story';
  page.search.listeners.input();
  assert.equal(page.noStories.hidden, false);
  assert.match(page.noStories.textContent, /No stories match/);
  assert.match(page.status.textContent, /0 stories/);
});

// Temporary Flagged detection test; do not merge.
