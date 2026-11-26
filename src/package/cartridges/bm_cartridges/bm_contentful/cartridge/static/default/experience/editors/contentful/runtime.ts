/**
 * Shared Lit API for the bundled editors and Configuration page. Vite resolves
 * these exports to one locally shipped runtime; components perform no remote
 * module loading and browser libraries never enter the Rhino server scope.
 * @packageDocumentation
 */
export { LitElement, html, nothing } from "lit";
export { repeat } from "lit/directives/repeat.js";
export { keyed } from "lit/directives/keyed.js";

export { live } from "lit/directives/live.js";
