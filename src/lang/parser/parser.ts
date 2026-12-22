import type { DiagnosticBag } from '../diagnostics';
import type { VbaLangLimits } from '../limits';
import type { Token } from '../tokens';
import { ArgumentParser } from './arguments';
import { BlockParser } from './blocks';
import { ConditionalParser } from './conditionals';
import { TokenCursor } from './cursor';
import { DeclarationParser } from './declarations';
import { ExpressionParser } from './expressions';
import { FileStatementParser } from './file-statements';
import { JumpParser } from './jumps';
import { LoopParser } from './loops';
import { ModuleParser } from './module';
import { ModuleDeclarationParser } from './module-declarations';
import { ProcedureParser } from './procedures';
import { StatementParser } from './statements';

/**
 * The recursive-descent parser of [MS-VBAL] 5: one cursor over the tokens and one part per
 * family of constructs. Construct one per token list.
 */
export class Parser {
	/** Plain Basic, where the parser stays as lenient as before about optional punctuation. */
	basic = false;
	readonly cursor: TokenCursor;
	readonly expressions = new ExpressionParser(this);
	readonly arguments = new ArgumentParser(this);
	readonly declarations = new DeclarationParser(this);
	readonly moduleDeclarations = new ModuleDeclarationParser(this);
	readonly blocks = new BlockParser(this);
	readonly conditionals = new ConditionalParser(this);
	readonly loops = new LoopParser(this);
	readonly statements = new StatementParser(this);
	readonly jumps = new JumpParser(this);
	readonly files = new FileStatementParser(this);
	readonly procedures = new ProcedureParser(this);
	readonly module = new ModuleParser(this);

	constructor(tokens: readonly Token[], diagnostics: DiagnosticBag, limits: VbaLangLimits) {
		this.cursor = new TokenCursor(tokens, diagnostics, limits);
	}
}
