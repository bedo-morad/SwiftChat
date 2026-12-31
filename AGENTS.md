# SwiftChat: instructions for coding agents

## All code

- **Build only what the task asks for, in its simplest form.** Options, settings and fallbacks wait until something needs them. Giving a named part of the page its own component is not extra; the frontend rules below ask for it.
- **Every changed line belongs to the task.** Remove what your own change left unused. Report other problems you notice and leave them as they are.
- **A bug fix starts with a test that fails because of the bug.**
- **Moved code and changed behaviour go in separate PRs.**

## Frontend (`SwiftChat-UI`)

Before you write or review frontend code, load two skills: `angular-style-guide` (splitting, folders, names) and `angular-developer` (how to use Angular). Without them, read <https://angular.dev/style-guide> and <https://github.com/angular/skills>. Where they disagree, the order is: this file, the style guide, `angular-developer`.

The goal is that someone who wants to change one thing knows which file to open. To change an icon in the pinned banner, they open `pinned-banner`, and it is there.

- **A part of the page with its own name and job is its own component**, such as the message menu or the recorder bar. A plain button or icon stays in its parent until several places use it.
- **Split by concept, never by line count.** In doubt, go smaller. A split is wrong when following one change means jumping between both halves.
- **Each component has its own folder** with its `.ts`, `.html`, `.scss` and `.spec.ts`. The template is always a separate file.
- **Folders follow the page**: a component used only inside another lives in that one's folder, as in `message-list/message-bubble/`. There is no `components/` or `services/` level in between.
- **Components show things. Services hold state, requests and logic**, with one job each.
- **Bring only the code you are changing up to these rules.** Leave the rest for its own change.
