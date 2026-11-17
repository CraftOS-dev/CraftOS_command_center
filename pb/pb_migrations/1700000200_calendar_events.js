/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const OPEN = { listRule: '', viewRule: '', createRule: '', updateRule: '', deleteRule: '' };
    const T = (name, max) => ({ name, type: 'text', max: max || 2000 });
    const B = (name) => ({ name, type: 'bool' });

    const col = new Collection({
      name: 'calendar_events',
      type: 'base',
      ...OPEN,
      fields: [
        { name: 'title',       type: 'text', max: 255, required: true },
        { name: 'event_date',  type: 'text', max: 10,  required: true }, // YYYY-MM-DD
        { name: 'description', type: 'text', max: 2000 },
        { name: 'event_type',  type: 'text', max: 40 },  // custom | roadmap | sprint | compliance
        { name: 'owner',       type: 'text', max: 120 },
        { name: 'source_id',   type: 'text', max: 30 },  // id of linked record if any
        { name: 'created',     type: 'autodate', onCreate: true },
        { name: 'updated',     type: 'autodate', onCreate: true, onUpdate: true },
      ],
    });
    app.save(col);
  },
  (app) => {
    const col = app.findCollectionByNameOrId('calendar_events');
    app.delete(col);
  }
);
