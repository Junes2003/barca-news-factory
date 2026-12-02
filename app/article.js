const id = new URLSearchParams(window.location.search).get('id');
const article = window.articles[id];

if (!article) {
  window.location.replace('index.html#latest');
} else {
  document.title = `${article.title} | Barça News`;
  document.querySelector('#article-category').textContent = article.category;
  document.querySelector('#article-author').textContent = article.author;
  document.querySelector('#article-read-time').textContent = article.readTime;
  document.querySelector('#article-title').textContent = article.title;
  document.querySelector('#article-summary').textContent = article.summary;
  const content = document.querySelector('#article-content');
  article.paragraphs.forEach((text) => {
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    content.append(paragraph);
  });
}
