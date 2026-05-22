import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
export function Table(p: HTMLAttributes<HTMLTableElement>) { return <table {...p} className={cn("w-full text-sm", p.className)} />; }
export function Thead(p: HTMLAttributes<HTMLTableSectionElement>) { return <thead {...p} className={cn("border-b border-gray-200 bg-gray-50 text-left", p.className)} />; }
export function Tbody(p: HTMLAttributes<HTMLTableSectionElement>) { return <tbody {...p} />; }
export function Tr(p: HTMLAttributes<HTMLTableRowElement>) { return <tr {...p} className={cn("border-b border-gray-100", p.className)} />; }
export function Th(p: ThHTMLAttributes<HTMLTableCellElement>) { return <th {...p} className={cn("px-4 py-2 font-medium text-gray-600", p.className)} />; }
export function Td(p: TdHTMLAttributes<HTMLTableCellElement>) { return <td {...p} className={cn("px-4 py-2 text-gray-900", p.className)} />; }
