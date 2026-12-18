import { visit } from "unist-util-visit";

/**
 * Remark plugin to detect and transform mathgraph code blocks.
 * Converts ```mathgraph code blocks to interactive math graph components.
 * 
 * Syntax:
 * ```mathgraph
 * sliders:
 *   a: [min, default, max, step]
 *   b: [min, default, max, step]
 * expressions:
 *   - a*x^2 + b*x
 *   - sin(a*x) + b
 * axis: true
 * grid: true
 * ```
 */
export function remarkMathGraph() {
  return (tree) => {
    visit(tree, "code", (node) => {
      if (node.lang === "mathgraph") {
        const config = parseMathGraphConfig(node.value || "");
        const configJson = JSON.stringify(config);
        const graphId = `mathgraph-${Math.random().toString(36).substr(2, 9)}`;
        
        // 创建完整的 HTML 结构
        node.data = {
          hName: "div",
          hProperties: {
            className: ["math-graph-container"],
          },
          hChildren: [
            {
              type: "element",
              tagName: "div",
              properties: {
                className: ["math-graph-wrapper"],
              },
              children: [
                {
                  type: "element",
                  tagName: "div",
                  properties: {
                    className: ["math-graph-canvas"],
                    id: graphId,
                    "data-config": configJson,
                  },
                  children: [],
                },
              ],
            },
          ],
        };
        
        console.log('Generated HTML structure');
      }
    });
  };
}

function parseMathGraphConfig(content) {
  const config = {
    sliders: [],
    expressions: [],
    axis: true,
    grid: true,
  };
  
  const lines = content.split("\n");
  let currentSection = "";
  
  for (const line of lines) {
    const trimmed = line.trim();
    
    // 跳过空行和注释
    if (!trimmed || trimmed.startsWith("#")) continue;
    
    // 检测区块
    if (trimmed === "sliders:") {
      currentSection = "sliders";
      continue;
    }
    if (trimmed === "expressions:") {
      currentSection = "expressions";
      continue;
    }
    
    // 解析滑动条配置
    if (currentSection === "sliders") {
      const sliderMatch = trimmed.match(/^(\w+):\s*\[([^\]]+)\]$/);
      if (sliderMatch) {
        const name = sliderMatch[1];
        const values = sliderMatch[2].split(",").map((v) => parseFloat(v.trim()));
        if (values.length >= 3) {
          config.sliders.push({
            name,
            min: values[0],
            value: values[1],
            max: values[2],
            step: values[3] || 0.1,
          });
        }
      }
    }
    
    // 解析表达式
    if (currentSection === "expressions") {
      const exprMatch = trimmed.match(/^-\s*(.+)$/);
      if (exprMatch) {
        config.expressions.push(exprMatch[1].trim());
      }
    }
    
    // 解析其他配置
    if (trimmed.startsWith("axis:")) {
      config.axis = trimmed.split(":")[1].trim() === "true";
    }
    if (trimmed.startsWith("grid:")) {
      config.grid = trimmed.split(":")[1].trim() === "true";
    }
  }
  
  return config;
}
