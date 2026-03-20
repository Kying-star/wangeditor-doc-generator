/**
 * Script to validate if the generated JSON strictly follows WangEditor v5 Slate.js rules.
 * Other agents can invoke this script to ensure their output is safe to inject into the editor.
 */
const fs = require('fs');
const path = require('path');

function validateWangEditorJSON(data) {
  const errors = [];

  if (!Array.isArray(data)) {
    return { valid: false, errors: ['Root must be an array of nodes.'] };
  }

  function validateNode(node, path = 'root') {
    // 1. Text node check
    if (node.text !== undefined) {
      if (typeof node.text !== 'string') {
        errors.push(`${path}: Text node "text" property must be a string.`);
      }
      return; // Leaf node, stop traversal
    }

    // 2. Block node check
    if (!node.type) {
      errors.push(`${path}: Block node is missing a "type" property.`);
      return;
    }

    if (!Array.isArray(node.children)) {
      errors.push(`${path} [${node.type}]: Block node must have a "children" array.`);
      return;
    }

    // 3. Strict Rule: No nested lists
    if (node.type === 'bulleted-list' || node.type === 'numbered-list') {
      errors.push(`${path}: WangEditor v5 does NOT support bulleted-list or numbered-list wrappers. Use flat "list-item" with level and ordered properties instead.`);
    }

    // 4. Strict Rule: Table cells can only contain text nodes
    if (node.type === 'table-cell') {
      node.children.forEach((child, i) => {
        if (child.text === undefined) {
          errors.push(`${path}.children[${i}]: table-cell children MUST be pure text nodes. Found block node type "${child.type}".`);
        }
      });
    }

    // 5. Strict Rule: Void nodes
    const voidNodes = ['image', 'video', 'divider'];
    if (voidNodes.includes(node.type)) {
      if (node.children.length !== 1 || node.children[0].text !== '') {
        errors.push(`${path} [${node.type}]: Void nodes MUST have exactly one child: { text: "" }.`);
      }
    }

    // Recursively check children
    if (Array.isArray(node.children)) {
      node.children.forEach((child, index) => {
        validateNode(child, `${path}.children[${index}]`);
      });
    }
  }

  data.forEach((node, index) => {
    validateNode(node, `node[${index}]`);
  });

  // Also validate against JSON Schema if ajv is available
  try {
    const Ajv = require('ajv');
    const ajv = new Ajv({ allErrors: true });
    const schemaPath = path.resolve(__dirname, '../references/schema.json');
    if (fs.existsSync(schemaPath)) {
      const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf-8'));
      const validate = ajv.compile(schema);
      const valid = validate(data);
      if (!valid) {
        validate.errors.forEach(err => {
          errors.push(`Schema Error at ${err.instancePath || 'root'}: ${err.message}`);
        });
      }
    }
  } catch (e) {
    // Silently ignore if ajv is not installed, fallback to manual validation
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

// Read from stdin if executed directly via Node
if (require.main === module) {
  let input = '';
  process.stdin.on('data', chunk => {
    input += chunk;
  });
  process.stdin.on('end', () => {
    try {
      const json = JSON.parse(input);
      const result = validateWangEditorJSON(json);
      if (result.valid) {
        console.log('✅ VALID WangEditor v5 JSON structure.');
        process.exit(0);
      } else {
        console.error('❌ INVALID WangEditor v5 JSON structure. Errors found:');
        result.errors.forEach(e => console.error(`  - ${e}`));
        process.exit(1);
      }
    } catch (e) {
      console.error('❌ Failed to parse input as JSON:', e.message);
      process.exit(1);
    }
  });
}

module.exports = { validateWangEditorJSON };
