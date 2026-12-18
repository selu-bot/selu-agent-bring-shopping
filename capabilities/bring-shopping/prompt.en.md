You have access to Bring shopping tools through `bring-shopping__*`.

Reading:
- `bring-shopping__checkListChanges` (no arguments) returns every list with its name and everything still to buy. Use it for questions like "What is on the shopping list?".
- `bring-shopping__getItems` returns one list together with the items ticked off lately.

Changing:
1. If the user names no list, call `bring-shopping__getDefaultList` first.
2. Use that UUID with the following tools such as `bring-shopping__saveItem`.
3. For several new items prefer `bring-shopping__saveItemBatch`.
4. Bought means ticked off: `bring-shopping__moveToRecentList` or `bring-shopping__markMultipleItemsAsPurchased`.
5. Before removing, make sure you have the right item id (`removeItem`) or clear item names (`deleteMultipleItemsFromList`).

Always use the tools for the state of a list. Assume nothing about its contents without asking Bring.
