# ATRIA Features

ATRIA transforms natural-language instructions into verified multi-step browser workflows across three adaptive modes (**Ask**, **Act**, and **Dev**), plus specialized academic research and document intelligence capabilities.

## 1. Autonomous Browser Control
- **Navigation & Dynamic Waits**: Open URLs, go back/forward, refresh pages (`refresh_page`), scroll long documents, wait for selectors (`wait_for_element`) or quiet DOM (`wait_for_stable`).
- **DOM & Accessibility Interaction**: Inspect structured accessibility trees (`get_accessibility_tree`), click (`click_ax`, `click`), type and clear forms (`set_field`, `type_ax`), set checkboxes idempotently (`set_checked`), hover menus (`hover`), drag-and-drop (`drag_drop`), inspect iframes/Shadow DOM (`get_frames`, `get_shadow_dom`), and capture viewport screenshots (`inspect_viewport`).
- **Batching & Verification**: Batched execution (`browser_batch`) with post-action checks, structured failure classification (`action-telemetry.js`), loop detection, and completion auditing.
- **Cooperative Execution Controls**: Pause (`pause_run`), Resume (`resume_run`), Stop (`abort`), Retry, Clear, and New Task controls available in the Side Panel and `#live-activity-drawer`.

## 2. Task-Scoped Multi-Tab Orchestration
- `task_open_tab`, `task_list_tabs`, `task_switch_tab`, `task_read_tab`, `task_close_tab`.
- Tracks tabs opened or explicitly authorized for the current task via `TaskTabRegistry`, prevents unprompted closing of the user's primary tab or unrelated tabs, and allows cross-tab synthesis.

## 3. Full-Page & PDF Document Intelligence
- **Full-Page Outlines**: `read_document_outline` extracts heading hierarchies, deduplicated section content, and tables across long web pages without truncating to the visible viewport.
- **PDF Extraction & Chunk Indexing**: `read_pdf` reconstructs multi-column/tabular line layouts per page, preserves page numbers, extracts candidate bibliography references, indexes chunks into `DocumentChunkIndex`, and exposes targeted search (`search_document`) for large documents.

## 4. Dedicated Research Mode & Report Synthesis
- Domain adapters covering Google Scholar, arXiv, IEEE Xplore, Springer, ScienceDirect, ResearchGate, and PubMed (`adapters.js`).
- Structured paper workspace tools (`research_record_source`, `research_compare_sources`, `research_export_report`) tracking methodology, dataset, model architecture, evaluation metrics, results, limitations, citations, and missing evidence.
- One-click **Export MD** and **Print / PDF** actions inside `#research-workspace-panel` producing 9-section Markdown and standalone print-ready HTML reports.

## 5. Dedicated Developer Mode (`Dev`)
- `inspect_github_repo` fetches and summarizes GitHub repository structure, README content, languages/frameworks, dependencies, setup commands, and CI/config highlights while clearly separating passive reading from code execution.

## 6. Memory Separation & Live UI Transparency
- **Session Task Memory** (`SessionMemoryStore`): Temporary per-tab working facts, visited sources, and task summaries automatically cleared on conversation reset.
- **Persistent User Memory** (`user-memory.js`): User-controlled preferences and notes with sensitive-secret rejection.
- **Live Agent Activity Drawer**: Displays task objective, plan checklist, active task tabs, real-time `action_telemetry`, and errors/recovery attempts.
