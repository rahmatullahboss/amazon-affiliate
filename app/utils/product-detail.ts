interface ProductEditorialSection {
  heading: string;
  body: string;
  bullets: string[];
}

export function getProductDetailTitleClass(title: string): string {
  const normalizedLength = title.trim().length;

  if (normalizedLength > 90) {
    return "mt-5 text-2xl font-black leading-tight tracking-[-0.02em] text-gray-950 break-words md:text-3xl xl:text-[2.6rem]";
  }

  return "mt-5 text-3xl font-black leading-tight tracking-[-0.02em] text-gray-950 break-words md:text-4xl";
}

export function getInitialPublicMarketplace(
  availableMarketplaces: string[],
  currentMarketplace: string | null | undefined
): string | null {
  const normalizedCurrent = currentMarketplace?.trim().toUpperCase() || null;

  if (normalizedCurrent && availableMarketplaces.includes(normalizedCurrent)) {
    return normalizedCurrent;
  }

  return availableMarketplaces[0] ?? null;
}

export function getProductEditorialSections(
  reviewContent: string | null | undefined
): ProductEditorialSection[] {
  if (!reviewContent) {
    return [];
  }

  const sections: ProductEditorialSection[] = [];
  for (const rawSection of reviewContent.split(/\n{2,}/)) {
    const section = rawSection.trim();
    if (!section) continue;
    const lines = section.split("\n");
    const firstLine = lines[0];
    const separatorIndex = firstLine.indexOf(":");
    const heading = separatorIndex > 0
      ? firstLine.slice(0, separatorIndex).trim()
      : "Editorial Summary";
    const firstBodyLine = (separatorIndex > 0
      ? firstLine.slice(separatorIndex + 1)
      : firstLine).trim();
    const bodyLines: string[] = [];
    const bullets: string[] = [];
    if (firstBodyLine) bodyLines.push(firstBodyLine);
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (line.startsWith("•")) {
        const bullet = line.slice(1).trim();
        if (bullet) bullets.push(bullet);
      } else {
        bodyLines.push(line);
      }
    }
    sections.push({ heading, body: bodyLines.join(" "), bullets });
  }
  return sections;
}

// Editorial fields are plain text, never trusted HTML. Keep the tag/attribute
// vocabulary constant, and escape every dynamic text node before concatenation.
// One static fragment avoids building a React fiber/chunk for each bullet.
const EDITORIAL_ENTITIES: Record<string,string> = {
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#x27;",
};
function escapeEditorialText(value:string):string {
  return value.replace(/[&<>"']/g, character=>EDITORIAL_ENTITIES[character]);
}
export function renderProductEditorialHtml(reviewContent: string | null | undefined):string {
  let html="";
  for(const section of getProductEditorialSections(reviewContent)){
    html += '<div class="rounded-2xl border border-gray-200 bg-white/90 p-4"><p class="text-sm font-bold text-gray-900">'+escapeEditorialText(section.heading)+'</p>';
    if(section.body) html += '<p class="mt-2 text-sm leading-7 text-gray-700">'+escapeEditorialText(section.body)+'</p>';
    if(section.bullets.length){
      html += '<ul class="mt-3 space-y-2 text-sm leading-6 text-gray-700">';
      for(const bullet of section.bullets) html += '<li class="flex gap-2"><span class="mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-primary"></span><span>'+escapeEditorialText(bullet)+'</span></li>';
      html += '</ul>';
    }
    html += '</div>';
  }
  return html;
}

export function getPublicProductPageCallout(): {
  eyebrow: string;
  title: string;
  body: string;
} {
  return {
    eyebrow: "Amazon destination",
    title: "Continue to Amazon when you are ready",
    body:
      "Use this page for product research first. When you choose a marketplace, you will leave DealsRky and continue to Amazon for current pricing, delivery details, reviews, and checkout.",
  };
}
