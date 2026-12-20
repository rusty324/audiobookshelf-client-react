'use client'

import Btn from '@/components/ui/Btn'
import ToggleButtonGroup from '@/components/ui/ToggleButtonGroup'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import type { SeriesReadingOrderType, StoredSeriesReadingOrderType } from '@/types/api'

interface SeriesReadingOrderHeaderProps {
  seriesName: string
  order: SeriesReadingOrderType
  onOrderChange: (order: SeriesReadingOrderType) => void
  /** Hand-made orders saved for the series; null until known */
  storedOrders: StoredSeriesReadingOrderType[] | null
  canEdit: boolean
  onEdit: () => void
}

/**
 * The top of the series page: the series name, then a toggle between the
 * orders the books can be shown in.
 */
export default function SeriesReadingOrderHeader({ seriesName, order, onOrderChange, storedOrders, canEdit, onEdit }: SeriesReadingOrderHeaderProps) {
  const t = useTypeSafeTranslations()

  const items: { text: string; value: SeriesReadingOrderType }[] = [
    { text: t('LabelReadingOrderSeries'), value: 'series' },
    { text: t('LabelReadingOrderPublication'), value: 'publication' },
    { text: t('LabelReadingOrderChronological'), value: 'chronological' },
    { text: t('LabelReadingOrderCustom'), value: 'custom' }
  ]

  const isHandMade = order === 'chronological' || order === 'custom'
  const isUnset = isHandMade && storedOrders !== null && !storedOrders.includes(order)

  let note: string | null = null
  if (order === 'publication') note = t('MessagePublicationOrderHelp')
  else if (isUnset) note = t(order === 'chronological' ? 'MessageChronologicalOrderNotSet' : 'MessageCustomOrderNotSet')

  return (
    <div className="w-full px-4 pt-4 pb-2 sm:px-8">
      <h1 className="mb-4 text-2xl font-semibold break-words sm:text-3xl">{seriesName}</h1>

      <div className="flex flex-wrap items-center gap-3">
        <div className="max-w-full overflow-x-auto">
          <ToggleButtonGroup
            items={items}
            value={order}
            size="small"
            ariaLabel={t('HeaderReadingOrder')}
            onChange={(value) => onOrderChange(value as SeriesReadingOrderType)}
          />
        </div>
        {isHandMade && canEdit && (
          <Btn size="small" onClick={onEdit}>
            {t('ButtonEditOrder')}
          </Btn>
        )}
      </div>

      {note && <p className="text-foreground-muted mt-3 text-sm">{note}</p>}
    </div>
  )
}
