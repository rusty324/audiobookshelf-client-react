import { MultiSelectItem } from '@/components/ui/MultiSelect'
import TwoStageMultiSelect, { splitFullText, TwoStageMultiSelectContent } from '@/components/ui/TwoStageMultiSelect'

describe('<TwoStageMultiSelect />', () => {
  const items: MultiSelectItem<string>[] = [
    { value: 'se-1', content: 'The Expanse' },
    { value: 'se-2', content: 'Murderbot Diaries' }
  ]
  const selectedItems: MultiSelectItem<TwoStageMultiSelectContent>[] = [{ value: 'se-1', content: { value: 'The Expanse', modifier: '3' } }]

  const editFirstPill = (text: string) => {
    cy.get('[role="listitem"]').first().find('button[aria-label="Edit"]').click({ force: true })
    cy.get('[role="listitem"] input[type="text"]').should('have.value', 'The Expanse #3').clear().type(`${text}{enter}`)
  }

  it('edits the sequence of an existing pill', () => {
    const onItemEdited = cy.spy().as('onItemEdited')
    cy.mount(<TwoStageMultiSelect label="Series" items={items} selectedItems={selectedItems} onItemEdited={onItemEdited} />)

    editFirstPill('The Expanse #4')
    cy.get('@onItemEdited').should('have.been.calledWith', { value: 'se-1', content: { value: 'The Expanse', modifier: '4' } }, 0)
  })

  it('renames a pill to a known item, taking its id and spelling', () => {
    const onItemEdited = cy.spy().as('onItemEdited')
    cy.mount(<TwoStageMultiSelect label="Series" items={items} selectedItems={selectedItems} onItemEdited={onItemEdited} />)

    editFirstPill('murderbot diaries #2')
    cy.get('@onItemEdited').should('have.been.calledWith', { value: 'se-2', content: { value: 'Murderbot Diaries', modifier: '2' } }, 0)
  })

  it('renames a pill to a new item', () => {
    const onItemEdited = cy.spy().as('onItemEdited')
    cy.mount(<TwoStageMultiSelect label="Series" items={items} selectedItems={selectedItems} onItemEdited={onItemEdited} />)

    editFirstPill('Expanse Novellas')
    cy.get('@onItemEdited').should('have.been.calledWith', { value: 'new-Expanse Novellas', content: { value: 'Expanse Novellas', modifier: '' } }, 0)
  })

  it('offers known names, keeping the typed sequence', () => {
    cy.mount(<TwoStageMultiSelect label="Series" items={items} selectedItems={selectedItems} onItemEdited={cy.stub()} />)

    cy.get('[role="listitem"]').first().find('button[aria-label="Edit"]').click({ force: true })
    cy.get('[role="listitem"] datalist option').then((options) => {
      expect([...options].map((o) => (o as HTMLOptionElement).value)).to.deep.equal(['The Expanse #3', 'Murderbot Diaries #3'])
    })
  })

  it('still asks only for the sequence of a pill that was just added', () => {
    const onItemAdded = cy.spy().as('onItemAdded')
    cy.mount(<TwoStageMultiSelect label="Series" items={items} selectedItems={[]} onItemAdded={onItemAdded} />)

    cy.get('input[role="combobox"]').type('Murderbot{enter}')
    cy.get('[role="listitem"] input[type="text"]').should('have.value', '').type('5{enter}')
    cy.get('@onItemAdded').should('have.been.calledWithMatch', { content: { modifier: '5' } })
  })
})

describe('splitFullText', () => {
  it('splits at the last separator', () => {
    expect(splitFullText('The Expanse #3')).to.deep.equal({ value: 'The Expanse', modifier: '3' })
    expect(splitFullText('Book #1 Club #2.5')).to.deep.equal({ value: 'Book #1 Club', modifier: '2.5' })
    expect(splitFullText('The Expanse#3')).to.deep.equal({ value: 'The Expanse', modifier: '3' })
  })

  it('treats text without a name before the separator as the name', () => {
    expect(splitFullText('The Expanse')).to.deep.equal({ value: 'The Expanse', modifier: '' })
    expect(splitFullText('#Hashtag')).to.deep.equal({ value: '#Hashtag', modifier: '' })
  })
})
