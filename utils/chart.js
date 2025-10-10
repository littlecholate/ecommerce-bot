import { ChartJSNodeCanvas } from 'chartjs-node-canvas';
import { AttachmentBuilder } from 'discord.js';

export async function sendPriceChart(items) {
    // === 1. Prepare Data ===
    const labels = items.map((_, idx) => `#${idx + 1}`); // or use timestamps if available

    // === 2. Generate Chart Image ===
    const width = 800;
    const height = 400;
    const chartJSNodeCanvas = new ChartJSNodeCanvas({ width, height });

    const configuration = {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: '成交價格 (NT$)',
                    data: items,
                    fill: false,
                    borderColor: 'rgb(75, 192, 192)',
                    tension: 0.2,
                    pointRadius: 4,
                },
            ],
        },
        options: {
            plugins: {
                legend: { display: false },
                title: { display: false },
            },
            scales: {
                x: {
                    title: {
                        display: true,
                        text: '時間 (由近到遠)',
                        color: 'white',
                        font: { size: 16, weight: 'bold' },
                    },
                    ticks: {
                        color: 'white',
                        font: { weight: 'bold' },
                    },
                    grid: {
                        color: 'rgba(255,255,255,0.1)',
                    },
                },
                y: {
                    title: {
                        display: true,
                        text: '成交價格 (NT$)',
                        color: 'white',
                        font: { size: 16, weight: 'bold' },
                    },
                    ticks: {
                        color: 'white',
                        font: { weight: 'bold' },
                    },
                    grid: {
                        color: 'rgba(255,255,255,0.1)',
                    },
                },
            },
            backgroundColor: 'rgba(0,0,0,0)',
        },
    };

    const image = await chartJSNodeCanvas.renderToBuffer(configuration);
    const attachment = new AttachmentBuilder(image, { name: 'price-chart.png' });
    return attachment;
}
