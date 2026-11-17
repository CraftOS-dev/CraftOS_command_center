/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations todo list (Operations > Todo list), a company-operations task
 * board modeled on the Product > Sprint board, but app-native and company-wide:
 * no product scope and no story points. Fields:
 *   title, description, status todo|doing|review|done, owner,
 *   priority high|medium|low, due_date, order_idx, inline attachments.
 */
migrate(
  (app) => {
    const OPEN = { listRule: '', viewRule: '', createRule: '', updateRule: '', deleteRule: '' };
    const TS = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];
    const J = (name, maxSize) => ({ name: name, type: 'json', maxSize: maxSize || 250000 });
    const T = (name, max) => ({ name: name, type: 'text', max: max || 0 });
    const N = (name) => ({ name: name, type: 'number' });

    const c = new Collection(
      Object.assign(
        {
          type: 'base',
          name: 'ops_tasks',
          fields: [
            T('title', 500), T('description'), T('status', 20), T('owner', 120),
            T('priority', 20), T('due_date', 20), N('order_idx'), J('attachments', 100000),
          ].concat(TS),
        },
        OPEN,
      ),
    );
    c.indexes = ['CREATE INDEX idx_ops_tasks_status ON ops_tasks (status)'];
    app.save(c);
  },
  (app) => {
    try { app.delete(app.findCollectionByNameOrId('ops_tasks')); } catch (err) { /* ignore */ }
  },
);
