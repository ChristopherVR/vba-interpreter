import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import type { ProcedureDeclaration } from '../ast/declarations';
import type { Expression } from '../ast/expressions';
import type { ModuleNode } from '../ast/module';
import type { Statement } from '../ast/statements';
import { type ParseOptions, parseExpression, parseModule } from '../parse';

/** Removes spans, so trees compare by structure. */
export function strip<T>(value: T): T {
	return JSON.parse(JSON.stringify(value, (key, v) => (key === 'span' ? undefined : v)));
}

/** Parses a module and expects no diagnostics. */
export function parseOk(source: string, options?: ParseOptions): ModuleNode {
	const result = parseModule(source, options);
	expect(result.diagnostics.map((d) => `${d.span.start.line}:${d.span.start.column} ${d.message}`)).toEqual([]);
	return result.module;
}

/** The statements of `Sub T()` wrapped around `lines`, with no diagnostics. */
export function body(lines: string, options?: ParseOptions): readonly Statement[] {
	const module = parseOk(`Sub T()\n${lines}\nEnd Sub\n`, options);
	return (module.members[0] as ProcedureDeclaration).body;
}

/** The single statement of `line`, inside a procedure. */
export function statement(line: string): Statement {
	const statements = body(line);
	expect(statements).toHaveLength(1);
	return statements[0] as Statement;
}

/** A compact prefix form of an expression, for precedence tests. */
export function show(node: Expression | null): string {
	if (!node) return '_';
	switch (node.kind) {
		case 'NumberLiteral':
			return node.text;
		case 'StringLiteral':
			return JSON.stringify(node.value);
		case 'DateLiteral':
			return `#${node.value}#`;
		case 'BooleanLiteral':
			return String(node.value);
		case 'NothingLiteral':
			return 'Nothing';
		case 'EmptyLiteral':
			return 'Empty';
		case 'NullLiteral':
			return 'Null';
		case 'Name':
			return node.name.name + (node.name.suffix ?? '');
		case 'Me':
			return 'Me';
		case 'MemberAccess':
			return `${node.object ? show(node.object) : ''}.${node.member.name}`;
		case 'DictionaryAccess':
			return `${node.object ? show(node.object) : ''}!${node.key.name}`;
		case 'CallOrIndex':
			return `${show(node.target)}(${node.args.map((a) => (a.name ? `${a.name.name}:=` : '') + (a.byVal ? 'ByVal ' : '') + show(a.value)).join(', ')})`;
		case 'Paren':
			return `[${show(node.expression)}]`;
		case 'Unary':
			return `(${node.operator} ${show(node.operand)})`;
		case 'Binary':
			return `(${node.operator} ${show(node.left)} ${show(node.right)})`;
		case 'TypeOf':
			return `(TypeOf ${show(node.expression)} ${node.type.name})`;
		case 'New':
			return `(New ${node.type.name})`;
		case 'AddressOf':
			return `(AddressOf ${show(node.procedure)})`;
		case 'FileNumber':
			return `#${show(node.expression)}`;
		case 'InvalidExpression':
			return '<invalid>';
	}
}

/** `show` of a parsed expression, expecting no diagnostics. */
export function expr(source: string): string {
	const result = parseExpression(source);
	expect(result.diagnostics).toEqual([]);
	return show(result.expression);
}

/** A table of observed Office behaviour in `__fixtures__/<name>.json`. */
export function officeTable<T>(name: string): T {
	return JSON.parse(readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8')) as T;
}
