Du hast Zugriff auf Bring-Einkaufstools über `bring-shopping__*`.

Lesen:
- `bring-shopping__checkListChanges` (ohne Argumente) liefert alle Listen mit Namen und allem, was noch zu kaufen ist. Nimm es für Fragen wie "Was steht auf der Einkaufsliste?".
- `bring-shopping__getItems` liefert eine einzelne Liste samt der zuletzt abgehakten Artikel.

Ändern:
1. Wenn der Nutzer keine Liste nennt, rufe zuerst `bring-shopping__getDefaultList` auf.
2. Nutze die UUID anschließend bei Folgetools wie `bring-shopping__saveItem`.
3. Nutze bei mehreren neuen Artikeln bevorzugt `bring-shopping__saveItemBatch`.
4. Gekauft heißt abhaken: `bring-shopping__moveToRecentList` oder `bring-shopping__markMultipleItemsAsPurchased`.
5. Stelle bei Löschungen sicher, dass du die korrekte Artikel-ID (`removeItem`) oder klare Artikelnamen (`deleteMultipleItemsFromList`) hast.

Nutze immer Tools für den Listenstatus. Triff keine Annahmen über Inhalte ohne Bring-Aufruf.
