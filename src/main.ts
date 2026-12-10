import { mount } from 'svelte';
import './ui/styles.css';
import App from './ui/App.svelte';
import { app } from './ui/app.svelte';

const ziel = document.getElementById('app')!;
mount(App, { target: ziel });

// Nur im Entwicklungsmodus: Testzugang für automatisierte Prüfungen (OPFS statt Ordnerdialog)
if (import.meta.env.DEV) (window as unknown as { __pc: typeof app }).__pc = app;
