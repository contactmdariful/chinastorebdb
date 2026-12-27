/** The report pages: one list for the sidebar (Analytics) and for the Reports page itself. Keys are the ?tab= values. */
export interface ReportPage { key: string; label: string; hint: string }

export const REPORT_GROUPS: { title: string; items: ReportPage[] }[] = [
  { title: 'Money', items: [
    { key: 'overview', label: 'Overview', hint: 'How are we doing?' },
    { key: 'pnl', label: 'Profit & Loss', hint: 'Every cost, by day / week / month' },
    { key: 'adsprofit', label: 'Ads profit', hint: 'What each campaign and ad earned after its cost' },
    { key: 'products', label: 'Products', hint: 'Which products make money' },
    { key: 'courier', label: 'Courier & cash', hint: 'Delivery cost and what Steadfast owes you' },
    { key: 'expenses', label: 'Expenses', hint: 'Where money goes' },
    { key: 'close', label: 'Month close', hint: 'Check the month and close it' },
  ] },
  { title: 'Orders & stock', items: [
    { key: 'sales', label: 'Sales', hint: 'Orders and products sold' },
    { key: 'sources', label: 'Sources & Ads', hint: 'Which ads bring orders, Meta connection' },
    { key: 'cancels', label: 'Cancel reasons', hint: 'Why orders are cancelled' },
    { key: 'recovery', label: 'Recovery', hint: 'Incomplete checkouts and who came back' },
    { key: 'couriers', label: 'Courier outcomes', hint: 'Delivered / returned by courier' },
    { key: 'returns', label: 'Returns', hint: 'Parcels that came back' },
    { key: 'stock', label: 'Stock', hint: 'What is on the shelf' },
  ] },
  { title: 'Customers', items: [
    { key: 'customers', label: 'Customers', hint: 'Who buys' },
    { key: 'duplicates', label: 'Duplicates', hint: 'Repeat orders to check' },
  ] },
];

export const REPORT_PAGES: ReportPage[] = REPORT_GROUPS.flatMap((g) => g.items);
export const DEFAULT_REPORT_TAB = 'overview';
