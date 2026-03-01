"use strict";

import powerbi from "powerbi-visuals-api";
import "./../style/visual.less";
import * as d3 from "d3";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import VisualObjectInstance = powerbi.VisualObjectInstance;
import EnumerateVisualObjectInstancesOptions = powerbi.EnumerateVisualObjectInstancesOptions;

interface VisualSettings {
    xAxis: {
        show: boolean; color: string; fontSize: number; fontFamily: string; labelAngle: number;
        bold: boolean; italic: boolean; underline: boolean; maxHeight: number;
        showTitle: boolean; titleText: string; titleColor: string;
    };
    yAxis: {
        show: boolean; start: number | null; end: number | null;
        color: string; fontSize: number; fontFamily: string;
        showTitle: boolean; titleText: string; titleColor: string;
    };
    columns: {
        padding: number; startColor: string; increaseColor: string; decreaseColor: string; totalColor: string;
    };
    labels: {
        show: boolean; color: string; displayUnits: number; precision: number; fontSize: number; position: string; thousandsSeparator: boolean;
    };
    arrow: {
        show: boolean; bridgeHeight: number; lineColor: string; lineStrokeWidth: number; labelContent: string;
        fontColor: string; fontSize: number; fontFamily: string; bold: boolean;
    };
}

export class Visual implements IVisual {
    private svg: d3.Selection<SVGSVGElement, any, any, any>;
    private container: d3.Selection<SVGGElement, any, any, any>;
    private xAxisGroup: d3.Selection<SVGGElement, any, any, any>;
    private yAxisGroup: d3.Selection<SVGGElement, any, any, any>;
    private xAxisTitle: d3.Selection<SVGTextElement, any, any, any>;
    private yAxisTitle: d3.Selection<SVGTextElement, any, any, any>;

    private settings: VisualSettings = {
        xAxis: {
            show: true, color: "#777777", fontSize: 11, fontFamily: "Segoe UI", labelAngle: 0,
            bold: false, italic: false, underline: false, maxHeight: 25,
            showTitle: false, titleText: "", titleColor: "#333333"
        },
        yAxis: {
            show: true, start: null, end: null, color: "#777777",
            fontSize: 11, fontFamily: "Segoe UI", showTitle: false, titleText: "", titleColor: "#333333"
        },
        columns: {
            padding: 30, startColor: "#AAAAAA", increaseColor: "#00B050", decreaseColor: "#FF0000", totalColor: "#2F5597"
        },
        labels: {
            show: true, color: "#333333", displayUnits: 0, precision: 0, fontSize: 12, position: "auto", thousandsSeparator: true
        },
        arrow: {
            show: false, bridgeHeight: 40, lineColor: "#333333", lineStrokeWidth: 1, labelContent: "both",
            fontColor: "#333333", fontSize: 12, fontFamily: "Segoe UI", bold: true
        }
    };

    constructor(options: VisualConstructorOptions) {
        this.svg = d3.select(options.element).append('svg').classed('waterfall-chart', true);
        this.container = this.svg.append("g").classed("container", true);
        this.xAxisGroup = this.container.append("g").classed("x-axis", true);
        this.yAxisGroup = this.container.append("g").classed("y-axis", true);
        this.xAxisTitle = this.container.append("text").classed("x-axis-title", true).attr("text-anchor", "middle");
        this.yAxisTitle = this.container.append("text").classed("y-axis-title", true).attr("text-anchor", "middle").attr("transform", "rotate(-90)");
    }

    public update(options: VisualUpdateOptions) {
        const dataView = options.dataViews && options.dataViews[0];
        if (!dataView || !dataView.categorical || !dataView.categorical.values) return;
        this.parseSettings(dataView);

        const values = dataView.categorical.values;
        let chartData = [];
        let runningTotal = 0;

        const firstMeasure = values[0];
        const firstVal = <number>firstMeasure.values[0];
        runningTotal = firstVal;
        
        chartData.push({ category: firstMeasure.source.displayName, value: firstVal, start: 0, end: firstVal, type: "base" });

        for (let i = 1; i < values.length; i++) {
            const measure = values[i];
            const val = <number>measure.values[0] || 0;
            chartData.push({ category: measure.source.displayName, value: val, start: runningTotal, end: runningTotal + val, type: val >= 0 ? "increase" : "decrease" });
            runningTotal += val;
        }

        chartData.push({ category: "本期合计", value: runningTotal, start: 0, end: runningTotal, type: "total" });

        // --- 布局计算 ---
        const width = options.viewport.width;
        const height = options.viewport.height;
        
        // 动态增加顶部边距
        let margin = { top: 20, right: 20, bottom: 30, left: 50 };
        if (this.settings.arrow.show) {
            // 这里要给桥梁、文字、以及避让标签的空间 留足顶部空白
            margin.top = Math.max(20, this.settings.arrow.bridgeHeight + 60);
        }

        if (this.settings.xAxis.show) {
            if (this.settings.xAxis.labelAngle !== 0) {
                margin.bottom += this.settings.xAxis.fontSize * 4; 
            } else {
                margin.bottom += this.settings.xAxis.fontSize + 10;
            }
        }
        if (this.settings.xAxis.showTitle) margin.bottom += this.settings.xAxis.fontSize + 15;
        if (this.settings.yAxis.show) margin.left += 20;
        if (this.settings.yAxis.showTitle) margin.left += this.settings.yAxis.fontSize + 10;
        const maxBottom = height * (this.settings.xAxis.maxHeight / 100);
        if (margin.bottom > maxBottom) margin.bottom = maxBottom;
        
        const innerWidth = width - margin.left - margin.right;
        const innerHeight = height - margin.top - margin.bottom;

        this.svg.attr("width", width).attr("height", height);
        this.container.attr("transform", `translate(${margin.left}, ${margin.top})`);

        // --- 比例尺 ---
        const xScale = d3.scaleBand()
            .domain(chartData.map(d => d.category))
            .range([0, innerWidth])
            .padding(this.settings.columns.padding / 100);

        let yMin = d3.min(chartData, d => Math.min(d.start, d.end));
        let yMax = d3.max(chartData, d => Math.max(d.start, d.end));
        if (this.settings.yAxis.start !== null) yMin = this.settings.yAxis.start;
        if (this.settings.yAxis.end !== null) yMax = this.settings.yAxis.end;
        if (yMin > 0 && this.settings.yAxis.start === null) yMin = 0;

        const yScale = d3.scaleLinear()
            .domain([yMin, yMax])
            .range([innerHeight, 0]);

        // --- 绘制 X 轴 ---
        if (this.settings.xAxis.show) {
            this.xAxisGroup.attr("transform", `translate(0, ${innerHeight})`).call(d3.axisBottom(xScale));
            const xText = this.xAxisGroup.selectAll("text");
            xText.style("fill", this.settings.xAxis.color).style("font-size", this.settings.xAxis.fontSize + "px").style("font-family", this.settings.xAxis.fontFamily).style("font-weight", this.settings.xAxis.bold ? "bold" : "normal").style("font-style", this.settings.xAxis.italic ? "italic" : "normal").style("text-decoration", this.settings.xAxis.underline ? "underline" : "none");
            const angle = this.settings.xAxis.labelAngle;
            if (angle !== 0) {
                xText.attr("transform", "rotate(" + angle + ")").style("text-anchor", "end").attr("dx", "-0.8em").attr("dy", "-0.5em");
            } else {
                xText.style("text-anchor", "middle").attr("transform", "none").attr("dx", "0").attr("dy", "0.71em");
            }
        } else { this.xAxisGroup.selectAll("*").remove(); }

        if (this.settings.xAxis.showTitle) {
            const title = this.settings.xAxis.titleText || "类别";
            this.xAxisTitle.attr("x", innerWidth / 2).attr("y", innerHeight + margin.bottom - 5).text(title).style("fill", this.settings.xAxis.titleColor).style("font-size", this.settings.xAxis.fontSize + "px").style("display", "block");
        } else { this.xAxisTitle.style("display", "none"); }

        // Y轴
        if (this.settings.yAxis.show) {
            this.yAxisGroup.call(d3.axisLeft(yScale));
            this.yAxisGroup.selectAll("text").style("fill", this.settings.yAxis.color).style("font-size", this.settings.yAxis.fontSize + "px").style("font-family", this.settings.yAxis.fontFamily);
        } else { this.yAxisGroup.selectAll("*").remove(); }
        
        if (this.settings.yAxis.showTitle) {
            const title = this.settings.yAxis.titleText || "数值";
            this.yAxisTitle.attr("x", -innerHeight / 2).attr("y", -margin.left + 15).text(title).style("fill", this.settings.yAxis.titleColor).style("font-size", this.settings.yAxis.fontSize + "px").style("display", "block");
        } else { this.yAxisTitle.style("display", "none"); }

        // --- 绘制图形 ---
        this.container.selectAll(".bar").remove();
        this.container.selectAll(".connector").remove();
        this.container.selectAll(".label").remove();
        this.container.selectAll(".growth-arrow").remove();
        this.container.selectAll(".growth-label").remove();
        this.svg.selectAll("defs").remove();

        for(let i = 0; i < chartData.length - 1; i++) {
            let curr = chartData[i];
            let next = chartData[i+1];
            this.container.append("line").classed("connector", true)
                .attr("x1", xScale(curr.category) + xScale.bandwidth() / 2)
                .attr("y1", yScale(curr.end))
                .attr("x2", xScale(next.category) + xScale.bandwidth() / 2)
                .attr("y2", yScale(curr.end))
                .attr("stroke", "#888").attr("stroke-dasharray", "4,2");
        }

        this.container.selectAll(".bar")
            .data(chartData)
            .enter().append("rect").classed("bar", true)
            .attr("x", d => xScale(d.category))
            .attr("width", xScale.bandwidth())
            .attr("y", d => yScale(Math.max(d.start, d.end)))
            .attr("height", d => Math.abs(yScale(d.start) - yScale(d.end)))
            .attr("fill", d => {
                if (d.type === "base") return this.settings.columns.startColor;
                if (d.type === "total") return this.settings.columns.totalColor;
                if (d.type === "increase") return this.settings.columns.increaseColor;
                return this.settings.columns.decreaseColor;
            });

        // 标签绘制
        if (this.settings.labels.show) {
            this.container.selectAll(".label")
                .data(chartData)
                .enter().append("text").classed("label", true)
                .text(d => this.formatNumber(d.value))
                .attr("x", d => xScale(d.category) + xScale.bandwidth() / 2)
                .attr("text-anchor", "middle")
                .attr("fill", this.settings.labels.color)
                .attr("font-size", this.settings.labels.fontSize + "px")
                .attr("y", d => {
                    const yTop = yScale(Math.max(d.start, d.end));
                    const yBottom = yScale(Math.min(d.start, d.end));
                    const barHeight = yBottom - yTop;
                    if (this.settings.labels.position === "inside") return yTop + barHeight / 2 + 5;
                    else if (this.settings.labels.position === "outside") return yTop - 5;
                    else { if (barHeight < 20) return yTop - 5; return d.value >= 0 ? yTop - 5 : yBottom + 15; }
                });
        }

        // --- 增长分析箭头 ---
        if (this.settings.arrow.show && chartData.length > 1) {
            const firstBar = chartData[0];
            const lastBar = chartData[chartData.length - 1]; 

            const x1 = xScale(firstBar.category) + xScale.bandwidth() / 2;
            const y1 = yScale(Math.max(firstBar.start, firstBar.end)); 
            
            const x2 = xScale(lastBar.category) + xScale.bandwidth() / 2;
            const y2 = yScale(Math.max(lastBar.start, lastBar.end)); 

            // 【核心修复1：计算避让高度】
            // 如果开启了标签，我们需要知道标签大概多高，然后把箭头的起始点往上推
            let labelOffset = 0;
            if (this.settings.labels.show) {
                // 如果标签显示在外部或自动模式下柱子上方，通常需要避让
                // 简单起见，只要开启标签，我们就预留 字体大小 + 5px 的空间
                labelOffset = this.settings.labels.fontSize + 5;
            }

            // 修正后的起点和终点 Y 坐标 (向上移动 offset)
            const yStart1 = y1 - labelOffset;
            const yStart2 = y2 - labelOffset;

            // 桥的高度现在是基于修正后的起点计算的
            // yBridge 必须比最高的起点 (y值最小) 还要高出 bridgeHeight
            const bridgeOffset = this.settings.arrow.bridgeHeight;
            const yBridge = Math.min(yStart1, yStart2) - bridgeOffset;

            this.svg.append("defs").append("marker")
                .attr("id", "arrowhead")
                .attr("viewBox", "0 -5 10 10")
                .attr("refX", 8)
                .attr("refY", 0)
                .attr("markerWidth", 6)
                .attr("markerHeight", 6)
                .attr("orient", "auto")
                .append("path")
                .attr("d", "M0,-5L10,0L0,5")
                .attr("fill", this.settings.arrow.lineColor);

            // 路径：从修正后的起点(yStart1)开始画
            const pathData = `M${x1},${yStart1} L${x1},${yBridge} L${x2},${yBridge} L${x2},${yStart2}`;

            this.container.append("path")
                .classed("growth-arrow", true)
                .attr("d", pathData)
                .attr("fill", "none")
                .attr("stroke", this.settings.arrow.lineColor)
                .attr("stroke-width", this.settings.arrow.lineStrokeWidth)
                .attr("marker-end", "url(#arrowhead)");

            const diff = lastBar.value - firstBar.value;
            const rate = firstBar.value !== 0 ? diff / firstBar.value : 0;
            
            let labelText = "";
            const formattedDiff = (diff > 0 ? "+" : "") + this.formatNumber(diff);
            const formattedRate = (rate > 0 ? "+" : "") + (rate * 100).toFixed(1) + "%";

            if (this.settings.arrow.labelContent === "value") labelText = formattedDiff;
            else if (this.settings.arrow.labelContent === "rate") labelText = formattedRate;
            else labelText = `${formattedDiff} (${formattedRate})`;

            this.container.append("text")
                .classed("growth-label", true)
                .attr("x", (x1 + x2) / 2)
                .attr("y", yBridge - 8)
                .attr("text-anchor", "middle")
                .text(labelText)
                .style("fill", this.settings.arrow.fontColor)
                .style("font-size", this.settings.arrow.fontSize + "px")
                .style("font-family", this.settings.arrow.fontFamily)
                .style("font-weight", this.settings.arrow.bold ? "bold" : "normal");
        }
    }

    private formatNumber(value: number): string {
        const units = this.settings.labels.displayUnits;
        const precision = this.settings.labels.precision;
        const useSeparator = this.settings.labels.thousandsSeparator;
        
        let displayValue = value;
        let suffix = "";

        // Case 1: 自动单位 (0)
        if (units === 0) {
            if (Math.abs(value) >= 1000000000) { displayValue = value / 1000000000; suffix = "bn"; return displayValue.toFixed(precision) + suffix; }
            else if (Math.abs(value) >= 1000000) { displayValue = value / 1000000; suffix = "M"; return displayValue.toFixed(precision) + suffix; }
            else if (Math.abs(value) >= 1000) { displayValue = value / 1000; suffix = "K"; return displayValue.toFixed(precision) + suffix; }
            else {
                // 数值较小，未被缩写
                if (useSeparator) {
                    return value.toLocaleString(undefined, { minimumFractionDigits: precision, maximumFractionDigits: precision });
                }
                return value.toFixed(precision);
            }
        } 
        // Case 2: 无单位 (1) - 【核心修复：之前漏掉了这个】
        else if (units === 1) {
            if (useSeparator) {
                return value.toLocaleString(undefined, { minimumFractionDigits: precision, maximumFractionDigits: precision });
            }
            return value.toFixed(precision);
        }
        // Case 3: 指定单位 (K, M, bn)
        else if (units === 1000) { displayValue = value / 1000; suffix = "K"; }
        else if (units === 1000000) { displayValue = value / 1000000; suffix = "M"; }
        else if (units === 1000000000) { displayValue = value / 1000000000; suffix = "bn"; }
        
        return displayValue.toFixed(precision) + suffix;
    }

    public enumerateObjectInstances(options: EnumerateVisualObjectInstancesOptions): VisualObjectInstance[] {
        const objectName = options.objectName;
        const instances: VisualObjectInstance[] = [];
        switch (objectName) {
            case 'xAxis': instances.push({ objectName, properties: this.settings.xAxis, selector: null }); break;
            case 'yAxis': instances.push({ objectName, properties: this.settings.yAxis, selector: null }); break;
            case 'columnSettings': instances.push({ objectName, properties: this.settings.columns, selector: null }); break;
            case 'dataLabels': instances.push({ objectName, properties: this.settings.labels, selector: null }); break;
            case 'connectorArrow': instances.push({ objectName, properties: this.settings.arrow, selector: null }); break;
        }
        return instances;
    }

    private parseSettings(dataView: any) {
        const metadata = dataView.metadata;
        if (!metadata || !metadata.objects) return;
        const objects = metadata.objects;
        if (objects.xAxis) {
            const o = objects.xAxis;
            if (o.show !== undefined) this.settings.xAxis.show = <boolean>o.show;
            if (o.color) this.settings.xAxis.color = o.color.solid.color;
            if (o.fontSize) this.settings.xAxis.fontSize = <number>o.fontSize;
            if (o.fontFamily) this.settings.xAxis.fontFamily = <string>o.fontFamily;
            if (o.labelAngle) this.settings.xAxis.labelAngle = <number>o.labelAngle;
            if (o.bold !== undefined) this.settings.xAxis.bold = <boolean>o.bold;
            if (o.italic !== undefined) this.settings.xAxis.italic = <boolean>o.italic;
            if (o.underline !== undefined) this.settings.xAxis.underline = <boolean>o.underline;
            if (o.maxHeight) this.settings.xAxis.maxHeight = <number>o.maxHeight;
            if (o.showTitle !== undefined) this.settings.xAxis.showTitle = <boolean>o.showTitle;
            if (o.titleText) this.settings.xAxis.titleText = <string>o.titleText;
            if (o.titleColor) this.settings.xAxis.titleColor = o.titleColor.solid.color;
        }
        if (objects.yAxis) {
            const o = objects.yAxis;
            if (o.show !== undefined) this.settings.yAxis.show = <boolean>o.show;
            if (o.start !== undefined) this.settings.yAxis.start = <number>o.start;
            if (o.end !== undefined) this.settings.yAxis.end = <number>o.end;
            if (o.color) this.settings.yAxis.color = o.color.solid.color;
            if (o.fontSize) this.settings.yAxis.fontSize = <number>o.fontSize;
            if (o.fontFamily) this.settings.yAxis.fontFamily = <string>o.fontFamily;
            if (o.showTitle !== undefined) this.settings.yAxis.showTitle = <boolean>o.showTitle;
            if (o.titleText) this.settings.yAxis.titleText = <string>o.titleText;
            if (o.titleColor) this.settings.yAxis.titleColor = o.titleColor.solid.color;
        }
        if (objects.columnSettings) {
            const o = objects.columnSettings;
            if (o.padding !== undefined) this.settings.columns.padding = <number>o.padding;
            if (o.startColor) this.settings.columns.startColor = o.startColor.solid.color;
            if (o.increaseColor) this.settings.columns.increaseColor = o.increaseColor.solid.color;
            if (o.decreaseColor) this.settings.columns.decreaseColor = o.decreaseColor.solid.color;
            if (o.totalColor) this.settings.columns.totalColor = o.totalColor.solid.color;
        }
        if (objects.dataLabels) {
            const o = objects.dataLabels;
            if (o.show !== undefined) this.settings.labels.show = <boolean>o.show;
            if (o.color) this.settings.labels.color = o.color.solid.color;
            if (o.displayUnits !== undefined) this.settings.labels.displayUnits = <number>o.displayUnits;
            if (o.precision !== undefined) this.settings.labels.precision = <number>o.precision;
            if (o.thousandsSeparator !== undefined) this.settings.labels.thousandsSeparator = <boolean>o.thousandsSeparator;
            if (o.fontSize) this.settings.labels.fontSize = <number>o.fontSize;
            if (o.position) this.settings.labels.position = <string>o.position;
        }
        if (objects.connectorArrow) {
            const o = objects.connectorArrow;
            if (o.show !== undefined) this.settings.arrow.show = <boolean>o.show;
            if (o.bridgeHeight !== undefined) this.settings.arrow.bridgeHeight = <number>o.bridgeHeight;
            if (o.lineColor) this.settings.arrow.lineColor = o.lineColor.solid.color;
            if (o.lineStrokeWidth) this.settings.arrow.lineStrokeWidth = <number>o.lineStrokeWidth;
            if (o.labelContent) this.settings.arrow.labelContent = <string>o.labelContent;
            if (o.fontColor) this.settings.arrow.fontColor = o.fontColor.solid.color;
            if (o.fontSize) this.settings.arrow.fontSize = <number>o.fontSize;
            if (o.fontFamily) this.settings.arrow.fontFamily = <string>o.fontFamily;
            if (o.bold !== undefined) this.settings.arrow.bold = <boolean>o.bold;
        }
    }
}