const menuButton = document.querySelector('.menu-toggle');
const navLinks = document.querySelector('.nav-links');

menuButton.addEventListener('click', () => {
  const isExpanded = menuButton.getAttribute('aria-expanded') === 'true';
  menuButton.setAttribute('aria-expanded', String(!isExpanded));
  navLinks.classList.toggle('open', !isExpanded);
});

navLinks.addEventListener('click', (event) => {
  if (event.target.closest('a')) {
    menuButton.setAttribute('aria-expanded', 'false');
    navLinks.classList.remove('open');
  }
});

// Keep the navigation toggle state in sync when moving back to desktop width.
window.addEventListener('resize', () => {
  if (window.innerWidth > 620) {
    menuButton.setAttribute('aria-expanded', 'false');
    navLinks.classList.remove('open');
  }
});

const categoryButtons = [...document.querySelectorAll('.category-filter')];
const featuredStory = document.querySelector('.featured-story');
const storyCards = [...document.querySelectorAll('.story-card')];
const noStories = document.querySelector('.no-stories');
const filterStatus = document.querySelector('.filter-status');

function categoryFor(articleId) {
  const category = window.articles?.[articleId]?.category?.toUpperCase() || '';
  if (category.includes('TRANSFER')) return 'transfers';
  if (category === 'MATCHDAY' || category === 'MATCH' || category === 'MATCHES') return 'matches';
  return 'club-news';
}

// Derive categories from the same article records used by the detail pages.
featuredStory.dataset.category = categoryFor('lights');
storyCards.forEach((card) => {
  const link = card.querySelector('a[href*="article.html?id="]');
  const articleId = new URL(link.href, window.location.href).searchParams.get('id');
  card.dataset.category = categoryFor(articleId);
});

function selectCategory(category, moveFocus = false) {
  categoryButtons.forEach((button) => {
    const selected = button.dataset.category === category;
    button.setAttribute('aria-pressed', String(selected));
    if (selected && moveFocus) button.focus();
  });

  featuredStory.hidden = category !== 'all' && featuredStory.dataset.category !== category;
  let visibleCards = 0;
  storyCards.forEach((card) => {
    const visible = category === 'all' || card.dataset.category === category;
    card.hidden = !visible;
    if (visible) visibleCards += 1;
  });
  noStories.hidden = visibleCards > 0 || !featuredStory.hidden;
  const visibleCount = visibleCards + (featuredStory.hidden ? 0 : 1);
  filterStatus.textContent = `${categoryButtons.find((button) => button.dataset.category === category).textContent}: ${visibleCount} ${visibleCount === 1 ? 'story' : 'stories'}.`;
}

categoryButtons.forEach((button, index) => {
  button.addEventListener('click', () => selectCategory(button.dataset.category));
  button.addEventListener('keydown', (event) => {
    let nextIndex;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % categoryButtons.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + categoryButtons.length) % categoryButtons.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = categoryButtons.length - 1;
    else return;
    event.preventDefault();
    selectCategory(categoryButtons[nextIndex].dataset.category, true);
  });
});
