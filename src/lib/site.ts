/** Who runs this copy of ClothCare. Change these if you run your own. */
export const owner = { name: 'asliutkarsh', url: 'https://github.com/asliutkarsh' };
/** An address for questions and complaints, shown on the website. Without one, people are sent to GitHub. */
export const contact: string | undefined = import.meta.env.VITE_CONTACT || 'utkarshjaiswal2580@gmail.com';
export const code = 'https://github.com/asliutkarsh/clothcare';
export const site = 'https://clothcare.pages.dev';
/** The day the privacy page and the terms last changed. */
export const updated = '25 December 2026';

/** The pages that are also saved as plain HTML, for search engines, link previews and browsers without JavaScript. */
export const open = {
  '/': { file: 'welcome.html', title: 'ClothCare — Wear more of what you own', about: 'Keep every piece you own in one place, shuffle outfits from what’s clean, and see what each wear really costs. Free, and no account needed.' },
  '/privacy': { file: 'privacy.html', title: 'Privacy · ClothCare', about: 'What ClothCare keeps, where it’s kept, who else is involved, and how to take your wardrobe with you or delete it.' },
  '/terms': { file: 'terms.html', title: 'Terms of use · ClothCare', about: 'Who ClothCare is for, what’s fine and what isn’t, and what happens if it ever stops.' },
} as const;
