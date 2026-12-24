const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("mes publications ouvrent les réponses sans afficher un score", async ({page}) => {
  await bootOnboarded(page);
  const r = await page.evaluate(() => {
    const post = { id:"dessin-a-moi", authorId:MY_UID || "me", authorName:"Lou", passion:"dessin", type:"text", text:"Où dessiner ?", comments:[], likes:436, liked:true, createdAt:Date.now() };
    state.userPosts.unshift(post);
    const box=document.createElement("div");
    box.innerHTML=renderPostHTML(post);
    return {text:box.querySelector(".post-actions").textContent.replace(/\s+/g," ").trim(), score:!!box.querySelector("[data-likers], [data-cmtlike], [data-action=like], [data-n]")};
  });
  expect(r).toEqual({text:"Répondre Partager",score:false});
});
