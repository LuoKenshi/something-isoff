export type TextInputLikeElement = {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
};

const TEXT_INPUT_TAGS = new Set<string>(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Pure predicate returning true when focus resides inside an editable DOM element.
 * Tested directly in Node without browser DOM dependencies.
 */
export function isEditableTextElement(
  element: TextInputLikeElement | null | undefined
): boolean {
  if (element === null || element === undefined) {
    return false;
  }
  if (element.isContentEditable === true) {
    return true;
  }
  const tag = element.tagName?.toUpperCase();
  return tag !== undefined && TEXT_INPUT_TAGS.has(tag);
}

/**
 * Checks global browser focus to prevent gameplay hotkeys or movement when
 * typing into a natural-language deduction input.
 */
export function isTextInputFocused(
  doc:
    | { readonly activeElement?: TextInputLikeElement | null }
    | undefined = typeof document !== 'undefined' ? document : undefined
): boolean {
  if (doc === undefined) {
    return false;
  }
  return isEditableTextElement(doc.activeElement);
}
