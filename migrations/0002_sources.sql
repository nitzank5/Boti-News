-- Feed sources. Feed URLs live here (the table), not in code: to fix or add a feed, update the row.
-- refresh_min: 15 for general news, 60 for the other topics.
INSERT OR IGNORE INTO sources (id, name, topic, feed_url, lang, refresh_min) VALUES
  ('ynet-main',    'ynet',        'news',    'https://www.ynet.co.il/Integration/StoryRss2.xml', 'he', 15),
  ('walla-israel', 'וואלה',       'news',    'https://www.walla.co.il/rss/feed/news/israel', 'he', 15),
  ('maariv-news',  'מעריב',       'news',    'https://www.maariv.co.il/rss/rsschadashot', 'he', 15),
  ('globes-main',  'גלובס',       'economy', 'https://www.globes.co.il/webservice/rss/rssfeeder.asmx/FeederNode?iID=585', 'he', 60),
  ('ynet-economy', 'ynet',        'economy', 'https://www.ynet.co.il/Integration/StoryRss6.xml', 'he', 60),
  ('ynet-cars',    'ynet',        'cars',    'https://www.ynet.co.il/Integration/StoryRss550.xml', 'he', 60),
  ('walla-cars',   'וואלה',       'cars',    'https://www.walla.co.il/rss/feed/cars', 'he', 60),
  ('globes-cars',  'גלובס',       'cars',    'https://www.globes.co.il/webservice/rss/rssfeeder.asmx/FeederNode?iID=3220', 'he', 60),
  ('verge-ai',     'The Verge',   'tech',    'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml', 'en', 60),
  ('techcrunch-ai','TechCrunch',  'tech',    'https://techcrunch.com/category/artificial-intelligence/feed/', 'en', 60);
