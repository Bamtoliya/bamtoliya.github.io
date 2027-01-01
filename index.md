---
title: home
layout: default
---

<section class="home-hero">
  <div class="home-hero-text">
    <h1>BamOwl</h1>
    <p>게임 엔진 개발기, CS 학습 노트, 일상 기록을 한곳에 모으는 개인 기술 블로그입니다.</p>
    <div class="home-hero-actions">
      <a class="btn-primary" href="{{ '/dev' | relative_url }}">개발기 보기</a>
      <a class="btn-secondary" href="{{ '/portfolio' | relative_url }}">포트폴리오</a>
      <a class="btn-secondary" href="{{ '/search/' | relative_url }}">검색</a>
    </div>
  </div>
  <a class="home-banner-card" href="https://www.youtube.com/channel/UCxLKxVXG1lG3YLZTctRybng" target="_blank" rel="noopener noreferrer" aria-label="BamOwl YouTube 채널 열기">
    <img src="{{ '/assets/img/Youtube-Banner.gif' | relative_url }}" alt="YouTube Banner">
  </a>
</section>

<section aria-label="카테고리 바로가기">
  <div class="section-heading">
    <h2>Categories</h2>
    <span>전체 {{ site.posts.size }}개의 글</span>
  </div>
  <div class="home-categories">
    {% assign home_cats = "dev,study,blog,game,diary,youtube,chzzk,twitch" | split: "," %}
    {% for key in home_cats %}
      {% assign count = site.posts | where: "category", key | size %}
      <a class="cat-summary-card" href="{{ '/' | append: key | relative_url }}">
        <span class="cat-summary-name">{{ key | capitalize }}</span>
        <span class="cat-summary-count">{{ count }}</span>
      </a>
    {% endfor %}
  </div>
</section>

<section aria-label="최신 글">
  <div class="section-heading">
    <h2>Latest Posts</h2>
    <span>최근 작성된 12개의 글</span>
  </div>
  <div class="post-grid">
    {% for post in site.posts limit: 12 %}
      {% assign excerpt_text = post.excerpt | strip_html | normalize_whitespace | truncate: 110 %}
      <article class="post-card">
        <div class="post-card-meta">
          {% if post.category and post.category != "" %}
          <a class="post-badge" href="{{ '/' | append: post.category | relative_url }}">{{ post.category }}</a>
          {% endif %}
          <time class="post-card-date" datetime="{{ post.date | date_to_xmlschema }}">{{ post.date | date: "%Y-%m-%d" }}</time>
        </div>
        <h3 class="post-card-title"><a href="{{ post.url | relative_url }}">{{ post.title }}</a></h3>
        {% if excerpt_text != "" %}
        <p class="post-card-excerpt">{{ excerpt_text }}</p>
        {% endif %}
        {% if post.tags.size > 0 %}
        <div class="post-card-tags">
          {% for tag in post.tags limit: 4 %}
            {% assign clean_tag = tag | strip %}
            {% if clean_tag != "" %}
            <a class="tag-chip" href="{{ '/search/' | relative_url }}?q={{ clean_tag | url_encode }}">#{{ clean_tag }}</a>
            {% endif %}
          {% endfor %}
        </div>
        {% endif %}
      </article>
    {% endfor %}
  </div>
</section>
