---
title: home
layout: default
---

<section class="banner">
    <div class="banner-box1">
        <a href="https://www.youtube.com/channel/UCxLKxVXG1lG3YLZTctRybng">
            <img src="/assets/img/Youtube-Banner.gif" alt="YouTube Banner" />
        </a>
    </div><!---Youtube banner and link-->

    


    
</section>



<section><!--Post Section-->
Latest Posts

<ul style="list-style:none;">
{% for post in site.posts limit: 10 %}
{% if post.category != empty %}
    <li>
        <h3>
        <a style="text-decoration:none; color: #aaa;" href="{{post.category}}">{{post.category}} ▶</a> 
        <a href="{{ post.url }}">{{ post.title }}</a><span class="date">{{post.date |  date: "%m/%d/%Y"}}</span></h3>      
    </li>
{% endif %}
{% endfor %}
</ul>

</section>