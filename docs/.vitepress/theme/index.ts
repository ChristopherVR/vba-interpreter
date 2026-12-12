// The documentation theme: VitePress's default layout with the site's own palette, type and
// components. The playground is loaded only on its page, and the VBA Worker only when a
// macro first runs.
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/400-italic.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/latin-700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import { defineAsyncComponent } from 'vue';
import type { Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme-without-fonts';
import './style.css';
import HomePage from './components/HomePage.vue';
import HostFlowDiagram from './components/HostFlowDiagram.vue';
import PipelineDiagram from './components/PipelineDiagram.vue';
import RunVba from './components/RunVba.vue';

const theme: Theme = {
	extends: DefaultTheme,
	enhanceApp({ app }) {
		app.component('HomePage', HomePage);
		app.component('PipelineDiagram', PipelineDiagram);
		app.component('HostFlowDiagram', HostFlowDiagram);
		app.component('RunVba', RunVba);
		app.component(
			'VbaPlayground',
			defineAsyncComponent(() => import('./components/Playground.vue')),
		);
	},
};

export default theme;
