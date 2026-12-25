'use client'

import { useCallback, useEffect, useState } from 'react'
import { MultiSelect, type MultiSelectItem } from './MultiSelect'

export interface TwoStageMultiSelectContent {
  value: string
  modifier: string
}

interface TwoStageMultiSelectProps {
  // Core props
  selectedItems: MultiSelectItem<TwoStageMultiSelectContent>[]
  items: MultiSelectItem<string>[]
  label: string
  delimiter?: string

  // Event handlers
  onItemAdded?: (item: MultiSelectItem<TwoStageMultiSelectContent>) => void
  onItemRemoved?: (item: MultiSelectItem<TwoStageMultiSelectContent>) => void
  onItemEdited?: (item: MultiSelectItem<TwoStageMultiSelectContent>, index: number) => void
  /** Called with the source and destination indices when an item is reordered. */
  onItemMoved?: (fromIndex: number, toIndex: number) => void

  // Validation
  onValidate?: (content: TwoStageMultiSelectContent) => string | null
  onValidationError?: (error: string) => void
  onDuplicateError?: (message: string) => void

  // Optional props
  disabled?: boolean
  /** Enable reordering of selected items via per-pill move up/down buttons. */
  orderable?: boolean
  dirty?: boolean
}

export default function TwoStageMultiSelect({
  selectedItems: selectedItemsProp,
  items,
  label,
  delimiter = ' #',
  onItemAdded,
  onItemRemoved,
  onItemEdited,
  onItemMoved,
  onValidate,
  onValidationError,
  onDuplicateError,
  disabled,
  orderable,
  dirty
}: TwoStageMultiSelectProps) {
  const [editingPillIndex, setEditingPillIndex] = useState<number | null>(null)
  const [isEditingNewItem, setIsEditingNewItem] = useState(false)
  const [selectedItems, setSelectedItems] = useState<MultiSelectItem<TwoStageMultiSelectContent>[]>(selectedItemsProp)

  // Fork: a pill that is already in the list edits as one string, "Name #sequence", so the
  // name can be changed too. A pill that was just added still asks only for its sequence.
  const separator = delimiter.trim() || '#'

  const onMutate = useCallback(
    (prev: TwoStageMultiSelectContent | null, text: string): TwoStageMultiSelectContent => {
      if (!prev) {
        // this is a new item, so we need to create a new item
        return { value: text, modifier: '' }
      }
      if (isEditingNewItem) {
        // the item was just added, so only its modifier is being entered
        return { value: prev.value, modifier: text }
      }
      return splitFullText(text, separator)
    },
    [isEditingNewItem, separator]
  )

  const getItemTextId = useCallback((item: TwoStageMultiSelectContent) => {
    return item.value
  }, [])

  const getFullText = useCallback(
    (item: TwoStageMultiSelectContent) => {
      return `${item.value}${item.modifier ? delimiter + item.modifier : ''}`
    },
    [delimiter]
  )

  const getEditableText = useCallback(
    (item: TwoStageMultiSelectContent) => {
      return isEditingNewItem ? item.modifier : getFullText(item)
    },
    [isEditingNewItem, getFullText]
  )

  const getReadOnlyPrefix = useCallback(
    (item: TwoStageMultiSelectContent) => {
      return isEditingNewItem ? `${item.value}${delimiter}` : ''
    },
    [isEditingNewItem, delimiter]
  )

  // Suggest the known names while a name is being edited, keeping the typed modifier
  const getEditSuggestions = useCallback(
    (text: string) => {
      if (isEditingNewItem) return []
      const { modifier } = splitFullText(text, separator)
      const suffix = modifier ? delimiter + modifier : ''
      return items.map((item) => `${item.content}${suffix}`)
    },
    [isEditingNewItem, items, separator, delimiter]
  )

  useEffect(() => {
    if (!isEditingNewItem) {
      setSelectedItems(selectedItemsProp)
    }
  }, [isEditingNewItem, selectedItemsProp])

  const handleItemAdded = useCallback(
    (item: MultiSelectItem<TwoStageMultiSelectContent>) => {
      item.content = { value: item.content.value, modifier: '' }
      setSelectedItems([...selectedItems, item])
      setEditingPillIndex(selectedItems.length)
      setIsEditingNewItem(true)
    },
    [selectedItems]
  )

  const handleItemRemoved = useCallback(
    (item: MultiSelectItem<TwoStageMultiSelectContent>) => {
      onItemRemoved?.(item)
      setIsEditingNewItem(false)
    },
    [onItemRemoved]
  )

  const handleItemEdited = useCallback(
    (item: MultiSelectItem<TwoStageMultiSelectContent>, index: number) => {
      if (isEditingNewItem) {
        onItemAdded?.(item)
      } else {
        // A renamed item is a different item: reuse the known one with that name, or mark it new
        const previous = selectedItems[index]
        const name = item.content.value
        let edited = item
        if (previous && previous.content.value.toLowerCase() !== name.toLowerCase()) {
          const known = items.find((i) => i.content.toLowerCase() === name.toLowerCase())
          edited = known ? { value: known.value, content: { ...item.content, value: known.content } } : { ...item, value: 'new-' + name }
        }
        onItemEdited?.(edited, index)
      }
      setIsEditingNewItem(false)
    },
    [onItemEdited, onItemAdded, isEditingNewItem, selectedItems, items]
  )

  const handleItemMoved = useCallback(
    (fromIndex: number, toIndex: number) => {
      setIsEditingNewItem(false)
      onItemMoved?.(fromIndex, toIndex)
    },
    [onItemMoved]
  )

  const handleEditingPillIndexChange = useCallback((index: number | null) => {
    setEditingPillIndex(index)
    setIsEditingNewItem(false)
  }, [])

  return (
    <MultiSelect
      selectedItems={selectedItems}
      items={items}
      onItemAdded={handleItemAdded}
      onItemRemoved={handleItemRemoved}
      onItemEdited={handleItemEdited}
      onItemMoved={handleItemMoved}
      orderable={orderable}
      label={label}
      showEdit={true}
      editingPillIndex={editingPillIndex}
      onEditingPillIndexChange={handleEditingPillIndexChange}
      allowNew={true}
      showInput={true}
      disabled={disabled}
      dirty={dirty}
      onMutate={onMutate}
      onValidate={onValidate}
      onValidationError={onValidationError}
      onDuplicateError={onDuplicateError}
      getItemTextId={getItemTextId}
      getEditableText={getEditableText}
      getReadOnlyPrefix={getReadOnlyPrefix}
      getFullText={getFullText}
      getEditSuggestions={getEditSuggestions}
    />
  )
}

/**
 * Split "Name #modifier" at the last separator. Without a separator, or with nothing
 * before it, the whole text is the name.
 */
export function splitFullText(text: string, separator = '#'): TwoStageMultiSelectContent {
  const at = text.lastIndexOf(separator)
  const value = at === -1 ? '' : text.slice(0, at).trim()
  if (!value) return { value: text.trim(), modifier: '' }
  return { value, modifier: text.slice(at + separator.length).trim() }
}
