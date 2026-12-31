'use client'

import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { trapTabKey } from '@/lib/focusTrap'
import { mergeClasses } from '@/lib/merge-classes'
import type { DraggableSyntheticListeners } from '@dnd-kit/core'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/** Drag-to-reorder wiring from dnd-kit's `useSortable`, set only on orderable pills. */
export interface PillSortableProps {
  setNodeRef: (element: HTMLElement | null) => void
  listeners: DraggableSyntheticListeners | undefined
  style: React.CSSProperties
  isDragging: boolean
  /** Another pill is being dragged over this one and would take its place. */
  isDropTarget: boolean
}

interface PillProps<T> {
  item: T
  id: string
  isFocused: boolean
  disabled: boolean
  showEditButton: boolean
  isEditing?: boolean
  /** Show the reorder (move up/down) buttons. Rendered opposite the edit/remove cluster. */
  showMoveButtons?: boolean
  canMoveUp?: boolean
  canMoveDown?: boolean
  onMoveUp?: () => void
  onMoveDown?: () => void
  /** Makes the pill draggable to a new position. */
  sortable?: PillSortableProps
  getEditableText?: (item: T) => string
  getReadOnlyPrefix?: (item: T) => string
  getFullText?: (item: T) => string
  /** Suggestions for the edit input (a native datalist), from what has been typed so far. */
  getEditSuggestions?: (text: string) => string[]
  onMutate?: (prev: T | null, value: string) => T
  onValidate?: (content: T) => string | null
  onValidationError?: (error: string) => void
  onEditButtonClick?: () => void
  onClick: () => void
  onEdit?: (item: T) => void
  onRemove: (item: T) => void
  onEditDone?: (shouldRefocus?: boolean, cancelled?: boolean) => void
}

const Pill = <T,>({
  item,
  id,
  isFocused,
  disabled,
  showEditButton,
  isEditing = false,
  showMoveButtons = false,
  canMoveUp = false,
  canMoveDown = false,
  onMoveUp,
  onMoveDown,
  sortable,
  getEditableText,
  getReadOnlyPrefix,
  getFullText,
  getEditSuggestions,
  onMutate,
  onValidate,
  onValidationError,
  onEditButtonClick,
  onClick,
  onEdit,
  onRemove,
  onEditDone
}: PillProps<T>) => {
  const t = useTypeSafeTranslations()
  const [isInputReady, setIsInputReady] = useState(false)
  const [hasValidationError, setHasValidationError] = useState(false)

  const itemText = getEditableText ? getEditableText(item) : String(item)
  const readOnlyPrefix = getReadOnlyPrefix ? getReadOnlyPrefix(item) : undefined
  const fullText = getFullText ? getFullText(item) : itemText

  const [inputValue, setInputValue] = useState(itemText)
  const editSuggestions = useMemo(() => (isEditing && getEditSuggestions ? getEditSuggestions(inputValue) : []), [isEditing, getEditSuggestions, inputValue])

  const editInputRef = useRef<HTMLInputElement>(null)
  const cancelButtonRef = useRef<HTMLButtonElement>(null)
  const saveButtonRef = useRef<HTMLButtonElement>(null)
  const sizerRef = useRef<HTMLSpanElement>(null)
  const prefixRef = useRef<HTMLSpanElement>(null)
  const inputWidthRef = useRef<number>(0)
  const pillContainerRef = useRef<HTMLDivElement>(null)

  // Update input value when entering edit mode. A validation error does not outlive the edit.
  useEffect(() => {
    setHasValidationError(false)
    if (isEditing) {
      // itemText is now the editable portion
      setInputValue(itemText)
    }
  }, [isEditing, itemText])

  const updatePillMaxWidth = useCallback(() => {
    if (pillContainerRef.current) {
      const pillElement = pillContainerRef.current
      const parentElement = pillElement.parentElement
      if (!parentElement) return

      const parentStyle = window.getComputedStyle(parentElement)
      const parentPaddingLeft = parseFloat(parentStyle.paddingLeft)
      const parentPaddingRight = parseFloat(parentStyle.paddingRight)
      const parentContentWidth = parentElement.clientWidth - parentPaddingLeft - parentPaddingRight

      const pillStyle = window.getComputedStyle(pillElement)
      const pillMarginLeft = parseFloat(pillStyle.marginLeft)
      const pillMarginRight = parseFloat(pillStyle.marginRight)

      const maxPillWidth = parentContentWidth - pillMarginLeft - pillMarginRight
      pillElement.style.maxWidth = `${maxPillWidth}px`
    }
  }, [])

  // Dynamically calculate and set the max width for the pill container, and update on resize.
  useEffect(() => {
    if (isEditing) {
      const pillContainer = pillContainerRef.current
      updatePillMaxWidth()
      window.addEventListener('resize', updatePillMaxWidth)

      return () => {
        window.removeEventListener('resize', updatePillMaxWidth)
        if (pillContainer) {
          pillContainer.style.maxWidth = ''
        }
      }
    }
  }, [isEditing, updatePillMaxWidth])

  // Focus the edit input when editing starts and input is rendered
  useEffect(() => {
    if (isEditing && editInputRef.current && isInputReady) {
      editInputRef.current.focus()
      //editInputRef.current.select()
    }
  }, [isEditing, isInputReady])

  // Calculate input width and prepare input for rendering
  useEffect(() => {
    if (isEditing && sizerRef.current && !isInputReady) {
      if (sizerRef.current) {
        if (inputValue) {
          const sizerWidth = sizerRef.current.getBoundingClientRect().width
          const newWidth = sizerWidth
          inputWidthRef.current = newWidth
        } else {
          inputWidthRef.current = 0
        }
        setIsInputReady(true)
      }
    }
  }, [isEditing, inputValue, isInputReady])

  // Update width while typing
  useEffect(() => {
    if (isEditing && sizerRef.current && isInputReady) {
      if (sizerRef.current) {
        const sizerWidth = sizerRef.current.getBoundingClientRect().width
        const newWidth = sizerWidth
        inputWidthRef.current = newWidth
        editInputRef.current?.style.setProperty('width', `${newWidth}px`)
      }
    }
  }, [inputValue, isEditing, isInputReady])

  // Start editing when edit button is clicked
  const handleEditButtonClick = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!disabled && showEditButton) {
      onEditButtonClick?.()
    }
  }

  // Handle edit input changes
  const handleEditInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputValue(e.target.value)
  }

  // Save the edit
  const handleSaveEdit = () => {
    const trimmedInput = inputValue.trim()
    const newContent = onMutate ? onMutate(item, trimmedInput) : (trimmedInput as T)

    // Validate the new content
    const error = onValidate?.(newContent)
    setHasValidationError(!!error)
    if (error) {
      onValidationError?.(error)
      return
    }

    const isEmpty = getFullText ? getFullText(newContent) === '' : trimmedInput === ''

    if (!isEmpty) {
      onEdit?.(newContent)
    }

    onEditDone?.(true, false) // Refocus input when explicitly saving
  }

  const handleCancelEdit = () => {
    // Reset to the original itemText
    setInputValue(itemText)
    setHasValidationError(false)
    onEditDone?.(true, true)
  }

  // Handle input blur - only exit edit mode, don't save
  const handleInputBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const newFocusTarget = e.relatedTarget as HTMLElement

    // Only exit edit mode if focus is moving outside the pill container
    if (!pillContainerRef.current?.contains(newFocusTarget)) {
      onEditDone?.(false, true)
    }
  }

  // Handle edit input key events
  const handleEditInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSaveEdit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      handleCancelEdit()
    }
  }

  // Tab trap for edit mode
  const handlePillKeyDown = (e: React.KeyboardEvent) => {
    trapTabKey(e, pillContainerRef.current)
  }

  // If editing, show the input field
  if (isEditing) {
    return (
      <div
        ref={pillContainerRef}
        id={id}
        cy-id={id}
        role="listitem"
        aria-label={t('LabelEditingItem', { item: readOnlyPrefix ? readOnlyPrefix + itemText : itemText })}
        className={mergeClasses(
          'bg-bg relative mx-0.5 my-0.5 flex flex-nowrap items-center justify-center rounded-full px-2 py-1 text-xs break-all',
          'z-10 ring',
          hasValidationError && 'ring-2 ring-red-500'
        )}
        tabIndex={-1}
        onMouseDown={(e) => e.preventDefault()}
        // A click that reached the input wrapper would move focus there and end the edit
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handlePillKeyDown}
      >
        <span ref={sizerRef} className="invisible absolute px-1 text-xs whitespace-pre">
          {inputValue}
        </span>
        <div className="inline" style={{ maxWidth: '85%' }}>
          {readOnlyPrefix && (
            <span ref={prefixRef} className="text-disabled text-xs">
              {readOnlyPrefix}
            </span>
          )}
          {isInputReady && (
            <input
              ref={editInputRef}
              type="text"
              value={inputValue}
              onChange={handleEditInputChange}
              onKeyDown={handleEditInputKeyDown}
              onBlur={handleInputBlur}
              className="border-none bg-transparent text-center text-xs outline-none [&::-webkit-calendar-picker-indicator]:hidden!"
              style={{ minWidth: '0px', width: `${inputWidthRef.current}px`, maxWidth: '100%', marginLeft: '-3px' }}
              autoComplete="off"
              list={editSuggestions.length > 0 ? `${id}-suggestions` : undefined}
              aria-label={t('LabelEditItem', { item: readOnlyPrefix ? readOnlyPrefix + itemText : itemText })}
              aria-describedby={`${id}-edit-instructions`}
            />
          )}
        </div>
        <div className="ms-1 flex items-center gap-1" role="group" aria-label={t('LabelEditActions')}>
          <button
            type="button"
            aria-label={t('ButtonCancelEdit')}
            className="material-symbols text-foreground focus:text-error hover:text-error cursor-pointer"
            style={{ fontSize: '1rem' }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleCancelEdit}
            ref={cancelButtonRef}
          >
            close
          </button>
          <button
            type="button"
            aria-label={t('ButtonSaveEdit')}
            className="material-symbols text-foreground focus:text-success hover:text-success cursor-pointer"
            style={{ fontSize: '1rem' }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleSaveEdit}
            ref={saveButtonRef}
          >
            check
          </button>
        </div>
        {editSuggestions.length > 0 && (
          <datalist id={`${id}-suggestions`}>
            {editSuggestions.map((suggestion) => (
              <option key={suggestion} value={suggestion} />
            ))}
          </datalist>
        )}
        <div id={`${id}-edit-instructions`} className="sr-only">
          {readOnlyPrefix ? t('LabelEditInstructionsWithPrefix', { prefix: readOnlyPrefix }) : t('LabelEditInstructions')}
        </div>
      </div>
    )
  }

  const { onMouseDown: dragMouseDown, ...otherDragListeners } = sortable?.listeners ?? {}

  return (
    <div
      ref={sortable?.setNodeRef}
      id={id}
      cy-id={id}
      role="listitem"
      className={mergeClasses(
        'group bg-bg relative mx-0.5 my-0.5 flex flex-nowrap items-center justify-center rounded-full px-2 py-1 text-xs break-all',
        !disabled && isFocused ? 'z-10 ring' : '',
        hasValidationError && 'ring-error ring-2',
        // No text selection or iOS callout, so a long press can pick the pill up
        sortable && 'cursor-grab select-none [-webkit-touch-callout:none]',
        sortable?.isDragging && 'ring-accent z-30 cursor-grabbing opacity-90 shadow-lg ring-2',
        sortable?.isDropTarget && 'outline-accent outline-2 outline-offset-1 outline-dashed'
      )}
      style={{ minWidth: (showEditButton ? 44 : 22) + (showMoveButtons ? 26 : 0), ...sortable?.style }}
      tabIndex={-1}
      // dnd-kit ignores events whose default is already prevented, so its listeners run first
      onMouseDown={(e) => {
        dragMouseDown?.(e)
        e.preventDefault()
      }}
      {...otherDragListeners}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onClick()
      }}
    >
      {!disabled && showMoveButtons && (
        <div
          className="absolute -inset-s-1 top-0 z-20 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          role="group"
          aria-label={t('LabelReorderActions')}
        >
          <button
            type="button"
            aria-label={t('ButtonMoveUp')}
            disabled={!canMoveUp}
            className="material-symbols bg-bg-alt text-foreground hover:text-success focus:text-success disabled:text-disabled flex h-3 w-3 cursor-pointer items-center justify-center rounded-full text-sm disabled:cursor-not-allowed"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation()
              onMoveUp?.()
            }}
            tabIndex={-1}
          >
            keyboard_arrow_up
          </button>
          <button
            type="button"
            aria-label={t('ButtonMoveDown')}
            disabled={!canMoveDown}
            className="material-symbols bg-bg-alt text-foreground hover:text-success focus:text-success disabled:text-disabled flex h-3 w-3 cursor-pointer items-center justify-center rounded-full text-sm disabled:cursor-not-allowed"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation()
              onMoveDown?.()
            }}
            tabIndex={-1}
          >
            keyboard_arrow_down
          </button>
        </div>
      )}
      {!disabled && (
        <div className="absolute -inset-e-1 top-0 z-20 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
          {showEditButton && (
            <button
              type="button"
              aria-label={t('ButtonEdit')}
              className="material-symbols bg-bg-alt text-foreground hover:text-warning flex h-3 w-3 cursor-pointer items-center justify-center rounded-full text-sm"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleEditButtonClick}
              tabIndex={-1}
            >
              edit
            </button>
          )}
          <button
            type="button"
            aria-label={t('ButtonRemove')}
            className="material-symbols bg-bg-alt text-foreground hover:text-error focus:text-error flex h-3 w-3 cursor-pointer items-center justify-center rounded-full text-sm"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation()
              onRemove(item)
            }}
            tabIndex={-1}
          >
            close
          </button>
        </div>
      )}
      <span className="relative transition-opacity duration-300 group-hover:opacity-75">{fullText}</span>
    </div>
  )
}

export default Pill
