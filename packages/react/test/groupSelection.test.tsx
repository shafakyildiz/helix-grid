// @vitest-environment jsdom
import { createRef } from "react"; import type { Grid } from "@helixgrid/core";
import { act, fireEvent, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { installDomStubs, renderGrid } from './helpers';

installDomStubs();
it('shows a mixed group checkbox when only one leaf is selected', () => {
  const ref = createRef<Grid<{id:number;city:string}>>();
  const {container} = renderGrid({gridRef:ref,
    data:[{id:1,city:'Paris'},{id:2,city:'Paris'}],columns:[{field:'city'}],
    getRowId:r=>r.id,groupBy:['city'],groupSelection:'descendants',
  });
  const grid = ref.current!;
  const input = () => within(container).getByLabelText('Select group Paris') as HTMLInputElement;
  act(()=>grid.selectRow(1));
  expect(input().indeterminate).toBe(true);
  fireEvent.click(input());
  expect(input().checked).toBe(true);
  expect(grid.getSelectedRows()).toHaveLength(2);
  fireEvent.click(input());
  expect(grid.getSelectedRows()).toHaveLength(0);
});
