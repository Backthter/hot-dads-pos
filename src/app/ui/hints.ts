/**
 * Every explanation the interface offers, in one place.
 *
 * These were scattered through the components as `title=""` strings and had
 * drifted into describing the implementation rather than the situation:
 * "voided orders are kept in history", "ungrouped sessions count as an event of
 * one", "lift above 1 means more than coincidence". All of those are true, and
 * none of them is what somebody standing at a counter needs to read.
 *
 * The rules used when rewriting them:
 *  · Say what pressing this does, or what this number means for the business.
 *  · Name the consequence, especially when it cannot be taken back.
 *  · No internal vocabulary — no ledgers, no rows, no scopes, no basis.
 *  · Short enough to read without stopping work.
 */

export const HINT = {
  /* --------------------------------------------------------------- global */
  back: 'Go back one step. Closes whatever you have open before leaving the section.',
  home: 'Back to the main menu.',
  toOrderMode: 'Take a new order.',
  toAllOrders: 'See every ticket on the board, including completed ones.',
  undo: 'Undo the last thing you did.',
  redo: 'Redo what you just undid.',
  nothingToUndo: 'Nothing to undo yet.',
  nothingToRedo: 'Nothing to redo.',
  logOut: 'Sign out. Nothing is lost — all your orders and stock stay saved.',

  /* ------------------------------------------------------------- ordering */
  clearCart: 'Empty this order and start it again. The order has not been rung up yet, so nothing is lost.',
  newOrder: 'Park this order and start a fresh one. You can switch back to it any time.',
  cancelEdit: 'Stop editing and leave the original order exactly as it was.',
  payCash: 'Ring the order up as paid in cash.',
  payTransfer: 'Ring the order up as paid by transfer.',
  saveEditCash: 'Save your changes to this order and mark it paid in cash.',
  saveEditTransfer: 'Save your changes to this order and mark it paid by transfer.',
  discount: 'Take money off this order. Type an amount in rupees, or start with % for a percentage.',
  clearDiscount: 'Remove the discount and go back to the full price.',
  cashGiven: 'What the customer handed over. The change is worked out for you.',
  notes: 'Anything the kitchen needs to know — no onions, extra sauce, a name to call out.',
  parkedTicket: 'An order you have set aside. Tap to carry on with it, or drag it onto Cash or Transfer to ring it up.',
  deleteParked: 'Drag a parked order here to throw it away.',
  soldOut: 'Stock says this cannot be made. You can still add it — the shop may have more than the app knows about.',

  /* ---------------------------------------------------------------- board */
  voidOrder:
    'Cancel this order. It stops counting towards your takings, its ingredients go back into stock, and it leaves the board — but it stays in your records, so the day\'s history is still true.',
  ticketPress: 'Press and hold a ticket, then push towards the stage you want to move it to.',
  grillFull: 'The grill is full of patties. Move something off it before adding more.',
  editingTicket: 'This ticket is open for editing in the ordering panel. Finish or cancel the edit to move it again.',
  collapsedGrill: 'Tap to scroll back to the top and see the grill in full.',
  completedThisSession: 'Show only the orders completed since this session started.',
  completedAll: 'Show every completed order, whichever session it came from.',

  /* -------------------------------------------------------------- session */
  startSession: 'Start a service. Tickets are numbered from 1 again for the kitchen, and everything sold gets grouped under this session.',
  pauseSession: 'Pause until you trade again. Time spent paused is not counted as trading time, so an overnight break will not flatten your hourly takings.',
  resumeSession: 'Carry on with this session. Ticket numbers continue where they left off.',
  endSession: 'Close this session for good. Nothing is deleted — the board goes back to showing your lifetime order numbers.',
  groupSessions: 'Put several sessions under one name — a three-day market run as one event.',
  ungroupSession: 'Take this session out of its event. It will still be reported on its own.',

  /* ------------------------------------------------------------ inventory */
  shelf: 'Everything you keep, and how much is left. Tap an item to add a delivery, write off waste, count it or edit it.',
  newStockItem: 'Something new to keep on the shelf — give it a name, whether it is weighed, poured or counted, and how much you have. Type 1.5kg or 2 L and it converts.',
  quantityField: 'Type the amount with its unit if it has one — 1.5kg, 250 ml, 2 L — or a bare number in the item’s own unit. The line underneath shows what will be stored.',
  portion: 'A named amount of something you buy by weight — a 130 g patty. Recipes can then say 1 patty and the shelf says about how many are left. Recipes keep their grams, so changing the size later does not change them.',
  noRecipe: 'Nothing on the shelf is assigned to this, so selling it takes nothing off and it cannot be costed. Tap to set what one uses.',
  assignStock: 'What one of each menu item uses from the shelf, so selling it takes the right amount off and its cost is known.',
  stockHistory: 'Everything that has gone in or out, newest first. An item’s sheet opens this filtered to that item.',
  undoMovement: 'Put this back the way it was. The correction is recorded rather than the original being erased, so the shelf and the history always agree.',
  stockTake: 'Count the whole shelf in one go. The difference against what the app expected is the useful part — it is where waste and over-portioning show up. To count one item, tap it and use Count.',
  reorderList: 'Everything that has run low or is about to, rounded up to whole packets, ready to print or take to the wholesaler.',
  prepList: 'How much of each thing to bring for one service, from what sessions like it were asked for, and what that needs from the shelf. Ready to print.',
  lowStockBadge: 'These have fallen to or below the level you set as low.',
  costPerUnit: 'What one unit costs you. Updated automatically whenever you record what a delivery cost, so your margins stay honest without anyone maintaining them.',
  packetCost: 'What one whole packet costs. Receiving three packets then works out the delivery cost on its own. Set it in the item’s Edit, with the packet size.',
  lowStockThreshold: 'Warn me when this drops to here.',

  /* ------------------------------------------------------------ analytics */
  revenueLocked: 'Money figures are hidden. Enter the PIN to show them.',
  lockRevenue: 'Hide the money figures again.',
  scopePicker: 'Choose the period, session or event these figures cover.',
  exportData: 'Save these figures as a spreadsheet.',
  filterMatchAll: 'Right now an order has to match every condition. Tap to switch to matching any one of them.',
  filterMatchAny: 'Right now an order only has to match one condition. Tap to switch to needing all of them.',
  boughtTogether: 'Pairs that sell together more often than chance would explain — worth putting side by side on the menu, or turning into a deal.',
  revenueByEvent: 'What each event took. A session you have not grouped is shown on its own.',
  salesTrend: 'Periods where you did not trade are left out rather than drawn as zero, so a closed Monday does not look like a bad Monday.',
  itemsByRevenue: 'A deal carries its whole price here, while the things inside it carry the units. That way neither is double-counted.',
  deadStock: 'Things you are holding that have not sold in a long time. Money sitting on a shelf.',
  costsPanel: 'The costs the till cannot see — the pitch fee, staff, fuel, packaging. Ingredients are worked out from stock on their own.',
  // `costFixed` and `costVariable` were here, and were removed in Phase 1C-ii-b.
  // They described the model ADR-012 replaced: "a cost that rises with every
  // sale" is exactly the `variable` that was removed for never saying what it
  // varied with. Nothing rendered them, so nothing on screen was wrong — but a
  // hint that contradicts the model is a hint waiting to be reconnected. What a
  // basis means now lives beside the control that sets it, in `BASIS_HINT` in
  // `CostsPanel`, where the five bases are named one at a time.
  breakEven: 'How much you need to take before the day starts making money.',

  /* ------------------------------------------------------------- settings */
  grillCapacity: 'How many patties fit on the grill at once. A double is two, a Meal Deal of two doubles is four. A ticket that does not fit says how many of its patties would, and a ticket with no burgers always fits.',
  tapToExpandParked: 'Let a tap on a parked order open its buttons, instead of only being able to drag it.',
  salesTax: 'Adds tax on top of the discounted price. Each order remembers the rate it was sold at, so changing this never rewrites the past.',
  discountPin: 'Ask for the manager PIN before any discount can be applied.',
  lightMode: 'A light theme, for working in bright daylight.',
  look: 'Darker takes the page to near-black, puts panels a clear step above it and sinks fields below it. Current is how it has always looked. The dark theme only — with Light mode on, this does nothing.',
  displayScale: 'Sizes the whole program, including how big everything is to press. Bigger is easier to hit but fits less on screen.',
  fullscreen: 'Fill the whole screen and hide the window bar.',
  changeCredentials: 'Change the username and password used to sign in.',
  changePin: 'Change the PIN that unlocks money figures in Analytics.',
  printer: 'Print a ticket automatically as soon as an order is taken.',
  printerName: 'Leave this empty to use whichever printer the computer treats as default.',
  testPrint: 'Send a sample ticket, to check the printer is working before service.',
  wipeData: 'Permanently deletes data. This cannot be undone, and there is no copy kept.',
  showInOrderMode: 'Show this item on the ordering screen. Turn it off to retire something without losing its sales history.',
  dealContents: 'What the customer gets in this deal. The price is worked out from the items inside it.',
  addOn: 'Make this an extra that goes on another item — extra cheese, an extra patty. It leaves the ordering grid and is offered by tapping a burger in the order instead. What it takes off the shelf is set in Recipes, like any item.',
  addOnFor: 'Which items this extra can go on. Leave every one off to offer it on everything that is not a deal.',
  patties: 'How many patties are in one of these, so the board can count singles and doubles for the grill. Leave it on — for anything that is not a burger.',
  reorderCategories: 'Drag to change the order the categories appear in on the ordering screen.',
} as const;

export type HintKey = keyof typeof HINT;
