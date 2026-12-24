import { matchesSheet } from '@ui-sdk/core';

/** Where a picker's focus goes as it opens. In a phone's sheet that is not its search field, whose keyboard would cover the list. */
export const pickerFocus = (field: string) => matchesSheet() ? 'content' : field;
