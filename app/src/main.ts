import "virtual:themes.css";
import "./app.css";

import { mount } from "svelte";

import App from "./App.svelte";
import { api } from "./lib/api";
import { language } from "./lib/lang";

// D'abord : les refus du cœur se lisent dans la même langue.
void api.speak(language);
mount(App, { target: document.getElementById("app")! });

// La seconde image ne commence qu'une fois la première peinte.
requestAnimationFrame(() => requestAnimationFrame(() => void api.showWindow()));
