/// <reference path="../pb_data/types.d.ts" />
/**
 * Dual-currency cash flow. `amount` stays the USD value (canonical for the
 * existing $ summary), and we add the native amount + the rate used so the
 * Money page can toggle USD/JPY. Imported bank transactions are JPY, each
 * converted to USD at that transaction's own historical rate.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('cash_flow_entries');
    col.fields.add(new TextField({ name: 'currency', max: 10 }));   // native currency, e.g. JPY / USD
    col.fields.add(new NumberField({ name: 'amount_jpy' }));        // amount in JPY
    col.fields.add(new NumberField({ name: 'fx_rate' }));           // JPY per 1 USD used for this entry
    app.save(col);
  },
  (app) => {
    const col = app.findCollectionByNameOrId('cash_flow_entries');
    col.fields.removeByName('currency');
    col.fields.removeByName('amount_jpy');
    col.fields.removeByName('fx_rate');
    app.save(col);
  }
);
