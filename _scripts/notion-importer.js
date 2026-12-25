const { Client } = require("@notionhq/client");
const { NotionToMarkdown } = require("notion-to-md");
const moment = require('moment');
const path = require('path');
const fs = require('fs');
const { escape } = require("querystring");

// Create a Notion client from an environment variable
const notion = new Client({
	auth: process.env.NOTION_TOKEN,
});

function escapeCodeBlock(body) {
	const regex = /```([\s\S]*?)```/g;
	return body.replace(regex, function (match, htmlBlock) {
	  return "\n{% raw %}\n```" + htmlBlock.trim() + "\n```\n{% endraw %}\n";
	});
  }

// passing notion client to the option
const n2m = new NotionToMarkdown({ notionClient: notion });


const { makeVideoTransformer, makeImageTransformer } = require("./notion-video");
const { removeRenderedTableChildren, fixDetailsMarkdown, postFileName } = require("./notion-format");
n2m.setCustomTransformer("video", makeVideoTransformer());
n2m.setCustomTransformer("image", makeImageTransformer());

// Query the database and filter out unpublished entries
(async () => {
	// ensure directory exists
	let root = path.join('_posts')
	fs.mkdirSync(root, { recursive: true })
	
	const lastUpdate = process.env.LAST_UPDATE;
	const databaseId = process.env.DATABASE_ID;
	// TODO has_more
	const response = await notion.databases.query({
		database_id: databaseId,
		filter: {
			"and" : [
				{
					property: "Publish",
					checkbox: {
						equals: true
					}
				},{
					timestamp: "last_edited_time",
					"last_edited_time": {
						on_or_after: lastUpdate
					}
				}				
			]			
		}
	})
	for (const r of response.results) {
		//console.log(r)
		const id = r.id
		// date
		let cdate = moment(r.created_time).format("YYYY-MM-DD HH:mm")
		let pcdate = r.properties?.['Date']?.['date']?.['start']
		if (pcdate) {
			cdate = moment(pcdate).format('YYYY-MM-DD HH:mm')
		}

		let edate = moment(r.last_edited_time).format("YYYY-MM-DD HH:mm")
		let pedate = r.properties?.['Date']?.['date']?.['start']
		if (pedate) {
			edate = moment(edate).format('YYYY-MM-DD HH:mm')
		}
		// title
		let title = id
		let ptitle = r.properties?.['Title']?.['title']
		if (ptitle?.length > 0) {
			title = ptitle[0]?.['plain_text']
		}
		// tags
		let tags = []
		let ptags = r.properties?.['Tags']?.['multi_select']
		for (const t of ptags) {
			const n = t?.['name']
			if (n) {
				tags.push(n)
			}
		}
		// categories
		let cat = r.properties?.['Category']?.['select']?.['name'];
		
		// comments
		//const comments = r.properties?.['No Comments']?.['checkbox'] == false

		// frontmatter
		let fmtags = ''
		if (tags.length > 0) {
			for (const t of tags) {
				fmtags += t + ','
			}
		}

		const fm =`---
layout: post
title: ${JSON.stringify(title)}
category: ${cat.toLowerCase()}
date: ${cdate}
last_modified_at: ${edate}
tags: [${fmtags}]
---
`
		const mdblocks = await n2m.pageToMarkdown(id);
		let md = n2m.toMarkdownString(removeRenderedTableChildren(mdblocks))["parent"];
		if (!md || typeof md !== "string" || md.trim() === "") {
    		continue;
		}

		md = fixDetailsMarkdown(md);
		md = escapeCodeBlock(md);
		
		const date = moment(r.created_time).format("YYYY-MM-DD")
		//writing to file
		const ftitle = postFileName(date, title)
		
		const rt = path.join('_posts', cat.toLowerCase())
		fs.mkdirSync(rt, { recursive: true });
		fs.writeFileSync(path.join(rt, ftitle), fm + md);
		console.log("Imported Notion page " + id + ": " + title);
	}


})();
