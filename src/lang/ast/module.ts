import type { Span } from '../span';
import type { Trivia } from '../tokens';
import type { ModuleMember } from './declarations';
import type { Expression } from './expressions';

/** `Name = value` inside a header `BEGIN ... END` block, value kept as written. */
export interface HeaderProperty {
	readonly kind: 'HeaderProperty';
	readonly span: Span;
	/** The property name. */
	readonly name: string;
	/** The raw value text, without a trailing comment: `-1`, `"UserForm1"`, `"Form.frx":0000`. */
	readonly value: string;
}

/** A `BEGIN ... END` block of an exported class or form, possibly nested (form controls). */
export interface HeaderBlock {
	readonly kind: 'HeaderBlock';
	readonly span: Span;
	/** The class id or type after `Begin` (`{C62A69F0-...}`, `Forms.CommandButton.1`), if any. */
	readonly type: string | null;
	/** The object name after it, if any. */
	readonly name: string | null;
	/** The `Name = value` lines of the block, in order. */
	readonly properties: readonly HeaderProperty[];
	/** Nested `BEGIN ... END` blocks (form controls), in order. */
	readonly children: readonly HeaderBlock[];
}

/** The `VERSION` line and `BEGIN` block that exported `.cls` and `.frm` files start with. */
export interface ModuleHeader {
	readonly kind: 'ModuleHeader';
	readonly span: Span;
	/** `1.0`, `5.00`. */
	readonly version: string;
	/** `VERSION 1.0 CLASS`. */
	readonly isClass: boolean;
	/** `Object = ...` lines between the `VERSION` line and the block. */
	readonly properties: readonly HeaderProperty[];
	/** The `BEGIN ... END` block, or null when there is none. */
	readonly block: HeaderBlock | null;
}

/** A `#If`, `#ElseIf`, `#Else`, `#End If` or `#Const` line and what it evaluated to. */
export interface ConditionalDirective {
	readonly kind: 'ConditionalDirective';
	readonly span: Span;
	/** Which directive it is; `#End If` and `#EndIf` are both `EndIf`. */
	readonly directive: 'If' | 'ElseIf' | 'Else' | 'EndIf' | 'Const';
	/** The constant a `#Const` defines. */
	readonly name: string | null;
	/**
	 * The condition of `#If`/`#ElseIf` or the value of `#Const`; null for `#Else` and `#End If`.
	 */
	readonly expression: Expression | null;
	/** The value of the `#Const` or condition; null when not evaluated (an inactive branch). */
	readonly value: ConditionalValue | null;
}

/** A conditional compilation value: VBA's `True` is the number -1. */
export type ConditionalValue = number | string;

/**
 * What kind of module the source is. `document` modules belong to a workbook, sheet or document
 * (`ThisWorkbook`, `Sheet1`, `ThisDocument`); `form` modules sit behind a UserForm.
 */
export type ModuleKind = 'standard' | 'class' | 'document' | 'form';

/** A parsed module. */
export interface ModuleNode {
	readonly kind: 'Module';
	readonly span: Span;
	/**
	 * The kind given in the parse options, else the kind inferred from the header and attributes.
	 */
	readonly moduleKind: ModuleKind;
	/** Option Compatible was supplied in an explicitly selected plain Basic module. */
	readonly basicCompatible?: true;
	/** The `VB_Name` attribute, when present. */
	readonly name: string | null;
	/** The header of an exported `.cls` or `.frm` file, or null. */
	readonly header: ModuleHeader | null;
	/** Declarations, options, attributes and procedures in source order. */
	readonly members: readonly ModuleMember[];
	/** Comments, `Rem` lines and line continuations, in source order. */
	readonly trivia: readonly Trivia[];
	/** Every conditional compilation directive, in source order. */
	readonly directives: readonly ConditionalDirective[];
	/** Source excluded by conditional compilation. */
	readonly inactiveRanges: readonly Span[];
}
