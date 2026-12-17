# Native components

The default Vue and Angular packages share the React renderer for editing, clipboard, drag-and-drop, panels and charts. For read-heavy tables you can import a smaller component from the same package. The native entries use Vue or Angular and the core directly. They do not load React at runtime. Installing the full package still installs React dependencies.

```ts
import { HelixGrid } from '@helixgrid/vue/native';
import '@helixgrid/vue/styles.css';
```

```ts
import { HelixGridComponent } from '@helixgrid/angular/native';
```

In Angular import `@helixgrid/angular/styles.css` from the global stylesheet. Use the same container height, data array, columns and row IDs as in the [Vue](../packages/vue/README.md) and [Angular](../packages/angular/README.md) examples.

Both native entries support virtual rows and columns, pinning, quick filtering, sorting, grouping, selection and themes. The Vue entry also accepts cell and empty slots. Choose the default entry for the full feature set. The [vanilla JavaScript component](../packages/dom/README.md) works without any framework.
