// Loupe — where to look for a design reference, by what is needed. Galleries point the way; the
// product they point to is what gets studied. Every address answered on 2026-12-27; galleries that
// turn automated visits away are left out. Printed by `research.mjs --where [need]`.
export const WHERE = {
    app: {
        need: 'real screens of an app, without an account',
        first: 'The product’s own help pages, changelog, templates and live demo. They show the real interface; its home page shows an advert.',
        ask: ['<product> help center <screen>', '<product> changelog new <feature>', '<product> live demo', 'open source <kind of app> demo'],
        look: [['Grafana Play, a live dashboard', 'https://play.grafana.org/'], ['Storybook showcase, live component libraries', 'https://storybook.js.org/showcase']],
    },
    flows: {
        need: 'a whole task, step by step',
        first: 'Walk the public part of the product itself: sign-up form, pricing, checkout up to payment.',
        ask: ['<product> onboarding flow', '<task> user flow examples'],
        look: [['Page Flows', 'https://pageflows.com/'], ['Mobbin', 'https://mobbin.com/'], ['Refero', 'https://refero.design/'], ['SaaS Frame', 'https://www.saasframe.io/']],
        note: 'Much of these needs an account. Use what is public.',
    },
    navigation: {
        need: 'headers, menus and footers',
        first: 'Three products with as many sections as yours; open every menu, at desktop and phone.',
        ask: ['<kind of product> mega menu', 'best navigation <kind of product>'],
        look: [['Navbar Gallery', 'https://www.navbar.gallery/'], ['Footer', 'https://www.footer.design/']],
    },
    components: {
        need: 'one control, done well',
        first: 'How several design systems solve the same control, then the published keyboard pattern.',
        ask: ['<component> design system guidelines'],
        look: [['Component Gallery', 'https://component.gallery/components/'], ['Design Systems Surf', 'https://designsystems.surf/'], ['ARIA patterns', 'https://www.w3.org/WAI/ARIA/apg/patterns/'], ['Checklist Design', 'https://www.checklist.design/']],
    },
    forms: {
        need: 'forms, checkout, settings',
        first: 'Tested patterns before pretty ones.',
        ask: ['<form> usability research', '<form> validation pattern'],
        look: [['GOV.UK patterns', 'https://design-system.service.gov.uk/patterns/'], ['Baymard benchmark', 'https://baymard.com/ux-benchmark'], ['NN/g articles', 'https://www.nngroup.com/articles/']],
    },
    data: {
        need: 'dashboards, tables, charts',
        first: 'A live demo you can sort and filter, not a picture of one.',
        ask: ['<kind of data> dashboard live demo', 'open source analytics demo'],
        look: [['Grafana Play', 'https://play.grafana.org/'], ['Carbon data table', 'https://carbondesignsystem.com/components/data-table/usage/']],
    },
    empty: {
        need: 'empty, loading and error states',
        first: 'Help pages titled “getting started” show the empty product.',
        ask: ['<product> getting started', 'empty state <kind of screen>'],
        look: [['Empty States', 'https://emptystat.es/']],
    },
    landing: {
        need: 'a marketing page',
        first: 'Competitors first: people will compare you with them. Then one outsider.',
        ask: ['<kind of product> alternatives', '<competitor> pricing'],
        look: [['CTA Gallery', 'https://www.cta.gallery/'], ['Awwwards', 'https://www.awwwards.com/websites/'], ['Minimal Gallery', 'https://minimal.gallery/'], ['httpster', 'https://httpster.net/']],
    },
    type: {
        need: 'typefaces and pairings',
        first: 'Type at the size and density of your screen, in use.',
        ask: ['<typeface> in use interface'],
        look: [['Typewolf', 'https://www.typewolf.com/'], ['Fonts In Use', 'https://fontsinuse.com/']],
    },
    colour: {
        need: 'colour and dark themes',
        first: 'Products that ship both themes; compare the same screen in each.',
        ask: ['<product> dark mode', 'design system colour tokens'],
        look: [['Realtime Colors', 'https://www.realtimecolors.com/'], ['Dark Design', 'https://www.dark.design/'], ['Radix Colors', 'https://www.radix-ui.com/colors']],
    },
    motion: {
        need: 'movement and feedback',
        first: 'Use it, don’t read about it: a picture can’t show motion.',
        ask: ['<interaction> animation interface'],
        look: [['60fps', 'https://60fps.design/']],
    },
    craft: {
        need: 'the overall standard',
        first: 'Winners in your own category, judged on use as well as looks.',
        ask: ['Apple Design Award <category> winner'],
        look: [['Apple Design Awards', 'https://developer.apple.com/design/awards/']],
    },
};
export function whereText(need = '') {
    const pick = need ? [[need, WHERE[need]]] : Object.entries(WHERE);
    return pick
        .map(([k, w]) => `${k}: ${w.need}\n  first: ${w.first}\n  search: ${w.ask.join(' | ')}\n${w.look.map(([n, u]) => `  ${n}: ${u}`).join('\n')}${w.note ? `\n  ${w.note}` : ''}`)
        .join('\n\n');
}
