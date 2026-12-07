// Because biome doesn't have a proper way to do this, we'll go with a manual script instead

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, matchesGlob } from "node:path";
import ts from "typescript";

type Insert = {
	at: number;
	text: string;
	order: number;
};

type Pass = (source: ts.SourceFile) => Insert[];

const root = join(import.meta.dirname, "..");
const check = process.argv.includes("--check");

const biomeIncludes = () => {
	const config = JSON.parse(readFileSync(join(root, "biome.json"), "utf8"));

	return config.files.includes as string[];
};

const isIncluded = (file: string, patterns: string[]) => {
	let included = false;

	for (const pattern of patterns) {
		if (pattern.startsWith("!")) {
			const glob = pattern.slice(1);

			if (matchesGlob(file, glob) || matchesGlob(file, `${glob}/**`)) {
				included = false;
			}
		} else if (matchesGlob(file, pattern)) {
			included = true;
		}
	}

	return included;
};

const listFiles = () => {
	const patterns = biomeIncludes();

	const output = execFileSync(
		"git",
		["ls-files", "--cached", "--others", "--exclude-standard"],
		{
			cwd: root,
			encoding: "utf8",
		},
	);

	return output
		.split("\n")
		.filter((file) => /\.(ts|tsx|js|mjs)$/.test(file))
		.filter((file) => isIncluded(file, patterns))
		.filter((file) => existsSync(join(root, file)));
};

const formatWithBiome = () => {
	execFileSync(
		join(root, "node_modules/.bin/biome"),
		["format", ".", "--write"],
		{
			cwd: root,
			stdio: "ignore",
		},
	);
};

const scriptKind = (file: string) => {
	if (file.endsWith(".tsx")) return ts.ScriptKind.TSX;

	if (file.endsWith(".ts")) return ts.ScriptKind.TS;

	return ts.ScriptKind.JSX;
};

const parse = (file: string, text: string) => {
	return ts.createSourceFile(
		file,
		text,
		ts.ScriptTarget.Latest,
		true,
		scriptKind(file),
	);
};

const lineOf = (source: ts.SourceFile, position: number) => {
	return source.getLineAndCharacterOfPosition(position).line;
};

const applyInserts = (text: string, inserts: Insert[]) => {
	const sorted = [...inserts].sort((a, b) => b.at - a.at || b.order - a.order);

	let result = text;

	for (const insert of sorted) {
		result = result.slice(0, insert.at) + insert.text + result.slice(insert.at);
	}

	return result;
};

const isNamedArrow = (node: ts.Node): node is ts.ArrowFunction => {
	if (!ts.isArrowFunction(node) || ts.isBlock(node.body)) return false;

	const parent = node.parent;

	if (ts.isVariableDeclaration(parent)) {
		return parent.initializer === node && ts.isIdentifier(parent.name);
	}

	if (ts.isPropertyDeclaration(parent)) return parent.initializer === node;

	return false;
};

const arrowInserts = (source: ts.SourceFile) => {
	const inserts: Insert[] = [];

	const visit = (node: ts.Node) => {
		if (isNamedArrow(node)) {
			inserts.push({
				at: node.body.getStart(source),
				text: "{ return ",
				order: 0,
			});

			inserts.push({
				at: node.body.getEnd(),
				text: "; }",
				order: 1,
			});
		}

		ts.forEachChild(node, visit);
	};

	visit(source);

	return inserts;
};

const tokenEnd = (
	node: ts.Node,
	kind: ts.SyntaxKind,
	source: ts.SourceFile,
) => {
	const token = node.getChildren(source).find((child) => child.kind === kind);

	return token ? token.getEnd() : node.getStart(source);
};

const wrapIfOwnLine = (
	inserts: Insert[],
	source: ts.SourceFile,
	anchor: number,
	body: ts.Statement,
) => {
	if (ts.isBlock(body)) return;

	if (lineOf(source, anchor) === lineOf(source, body.getStart(source))) return;

	inserts.push({
		at: body.getStart(source),
		text: "{ ",
		order: 0,
	});

	inserts.push({
		at: body.getEnd(),
		text: " }",
		order: 1,
	});
};

const isLoop = (node: ts.Node) => {
	return (
		ts.isForStatement(node) ||
		ts.isForInStatement(node) ||
		ts.isForOfStatement(node) ||
		ts.isWhileStatement(node)
	);
};

const braceInserts = (source: ts.SourceFile) => {
	const inserts: Insert[] = [];

	const visit = (node: ts.Node) => {
		if (ts.isIfStatement(node)) {
			const closeParen = tokenEnd(node, ts.SyntaxKind.CloseParenToken, source);

			wrapIfOwnLine(inserts, source, closeParen, node.thenStatement);

			if (node.elseStatement && !ts.isIfStatement(node.elseStatement)) {
				const elseKeyword = tokenEnd(node, ts.SyntaxKind.ElseKeyword, source);

				wrapIfOwnLine(inserts, source, elseKeyword, node.elseStatement);
			}
		}

		if (isLoop(node)) {
			const loop = node as ts.IterationStatement;
			const closeParen = tokenEnd(node, ts.SyntaxKind.CloseParenToken, source);

			wrapIfOwnLine(inserts, source, closeParen, loop.statement);
		}

		if (ts.isDoStatement(node)) {
			const doKeyword = tokenEnd(node, ts.SyntaxKind.DoKeyword, source);

			wrapIfOwnLine(inserts, source, doKeyword, node.statement);
		}

		ts.forEachChild(node, visit);
	};

	visit(source);

	return inserts;
};

const isMultiLine = (node: ts.Node, source: ts.SourceFile) => {
	return (
		lineOf(source, node.getStart(source)) !== lineOf(source, node.getEnd())
	);
};

const isModuleLink = (node: ts.Statement) => {
	return (
		ts.isImportDeclaration(node) ||
		ts.isImportEqualsDeclaration(node) ||
		(ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined)
	);
};

const statementKind = (node: ts.Statement) => {
	if (ts.isVariableStatement(node)) return "variable";

	return node.kind;
};

const needsBlankLine = (
	previous: ts.Statement,
	next: ts.Statement,
	source: ts.SourceFile,
) => {
	if (isModuleLink(previous) && isModuleLink(next)) return false;

	if (isMultiLine(previous, source) || isMultiLine(next, source)) return true;

	return statementKind(previous) !== statementKind(next);
};

const statementLists = (source: ts.SourceFile) => {
	const lists: ts.NodeArray<ts.Statement>[] = [source.statements];

	const visit = (node: ts.Node) => {
		if (ts.isBlock(node) || ts.isModuleBlock(node)) lists.push(node.statements);

		if (ts.isCaseClause(node) || ts.isDefaultClause(node)) {
			lists.push(node.statements);
		}

		ts.forEachChild(node, visit);
	};

	ts.forEachChild(source, visit);

	return lists;
};

const blankLineInserts = (source: ts.SourceFile) => {
	const inserts: Insert[] = [];
	const text = source.text;

	for (const statements of statementLists(source)) {
		for (let index = 1; index < statements.length; index++) {
			const previous = statements[index - 1];
			const next = statements[index];

			if (!needsBlankLine(previous, next, source)) continue;

			const gap = text.slice(previous.getEnd(), next.getStart(source));

			if (/\n[ \t]*\r?\n/.test(gap)) continue;

			const newline = gap.indexOf("\n");

			if (newline === -1) continue;

			inserts.push({
				at: previous.getEnd() + newline,
				text: "\n",
				order: 0,
			});
		}
	}

	return inserts;
};

const passes: Pass[] = [arrowInserts, braceInserts, blankLineInserts];

const runPass = (files: string[], pass: Pass) => {
	const changed: string[] = [];

	for (const file of files) {
		const path = join(root, file);
		const text = readFileSync(path, "utf8");
		const inserts = pass(parse(file, text));

		if (inserts.length === 0) continue;

		changed.push(file);

		if (!check) writeFileSync(path, applyInserts(text, inserts));
	}

	return changed;
};

const files = listFiles();

if (check) {
	const offending = new Set(passes.flatMap((pass) => runPass(files, pass)));

	for (const file of offending) console.error(`Code style: ${file}`);

	if (offending.size > 0) {
		console.error("Run `pnpm format` to fix these files.");
		process.exit(1);
	}
} else {
	formatWithBiome();

	for (const pass of passes) {
		runPass(files, pass);
		formatWithBiome();
	}
}
