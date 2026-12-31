import "virtual:themes.css";
import "./app.css";

import { mount } from "svelte";

import App from "./App.svelte";
import { api } from "./lib/api";

mount(App, { target: document.getElementById("app")! });

// La seconde image ne commence qu'une fois la première peinte.
requestAnimationFrame(() => requestAnimationFrame(() => void api.showWindow()));
