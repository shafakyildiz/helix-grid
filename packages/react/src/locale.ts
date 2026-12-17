import { createContext, useContext } from 'react';
export const TextContext = createContext<Record<string,string> | undefined>(undefined);
export function useText() {
  const labels = useContext(TextContext);
  return (message:string) => labels && Object.hasOwn(labels,message) ? labels[message] : message;
}
